(() => {
  const TIME_EPSILON = 1e-9; // Seconds, for contacts at a step boundary or at the same time.
  const POSITION_EPSILON = 1e-7; // Pixels, for face endpoints and corner quadrants.
  const MAX_IMPACTS_PER_STEP = 16;

  function advance(ball, seconds) {
    ball.x += ball.dx * seconds;
    ball.y += ball.dy * seconds;
  }

  function sweepRectangle(ball, rect, consider, motion = null) {
    const { x, y, dx, dy, radius } = ball;
    const { left, right, top, bottom } = rect;
    const leftSpeed = motion?.leftSpeed ?? 0;
    const rightSpeed = motion?.rightSpeed ?? 0;
    const centerSpeed = (leftSpeed + rightSpeed) / 2;

    const offsetX = x - Math.max(left, Math.min(right, x));
    const offsetY = y - Math.max(top, Math.min(bottom, y));
    const distanceSquared = offsetX * offsetX + offsetY * offsetY;
    if (distanceSquared < (radius - POSITION_EPSILON) ** 2) {
      if (distanceSquared > 0) {
        const distance = Math.sqrt(distanceSquared);
        const surfaceSpeed = offsetX < 0 ? leftSpeed : offsetX > 0 ? rightSpeed : centerSpeed;
        consider(0, offsetX / distance, offsetY / distance, radius - distance, surfaceSpeed);
      } else {
        // A center inside the rectangle has no closest-point normal.
        // Push it through the nearest face, including the ball's radius.
        const distances = [x - left, right - x, y - top, bottom - y];
        const face = distances.indexOf(Math.min(...distances));
        const surfaceSpeed = [leftSpeed, rightSpeed, centerSpeed, centerSpeed][face];
        consider(0, [-1, 1, 0, 0][face], [0, 0, -1, 1][face],
          radius + distances[face], surfaceSpeed);
      }
      return;
    }

    // Each face and its two corners move with the horizontal edge they
    // belong to. A growing paddle can have different speeds at each end.
    for (const sideX of [-1, 1]) {
      const faceX = sideX < 0 ? left : right;
      const surfaceSpeed = sideX < 0 ? leftSpeed : rightSpeed;
      const relativeX = dx - surfaceSpeed;
      if (relativeX * sideX < 0) {
        const time = (faceX + sideX * radius - x) / relativeX;
        const hitY = y + dy * time;
        if (hitY >= top - POSITION_EPSILON && hitY <= bottom + POSITION_EPSILON) {
          consider(time, sideX, 0, 0, surfaceSpeed);
        }
      }

      // Solve the ray-circle equation in each corner's frame of reference.
      // A root belongs to the corner only in its outward-facing quadrant.
      const speedSquared = relativeX * relativeX + dy * dy;
      for (const sideY of [-1, 1]) {
        const fromX = x - faceX;
        const fromY = y - (sideY < 0 ? top : bottom);
        const dot = fromX * relativeX + fromY * dy;
        const gap = fromX * fromX + fromY * fromY - radius * radius;
        const discriminant = dot * dot - speedSquared * gap;
        if (dot >= 0 || discriminant <= 0) continue;

        // This form avoids subtracting nearly equal terms near contact.
        const time = Math.max(0, gap) / (-dot + Math.sqrt(discriminant));
        const hitX = fromX + relativeX * time;
        const hitY = fromY + dy * time;
        if (hitX * sideX < -POSITION_EPSILON || hitY * sideY < -POSITION_EPSILON) continue;

        const length = Math.hypot(hitX, hitY);
        consider(time, hitX / length, hitY / length, 0, surfaceSpeed);
      }
    }

    if (dy !== 0) {
      const normalY = -Math.sign(dy);
      const faceY = dy > 0 ? top : bottom;
      const time = (faceY + normalY * radius - y) / dy;
      const hitX = x + dx * time;
      if (hitX >= left + leftSpeed * time - POSITION_EPSILON &&
          hitX <= right + rightSpeed * time + POSITION_EPSILON) {
        consider(time, 0, normalY, 0, centerSpeed);
      }
    }
  }

  function findImpact(ball, bricks, width, seconds, hitBricks, paddleMotion, elapsed) {
    const { x, y, dx, dy, radius } = ball;
    let earliest = Infinity;
    let contacts = [];

    function consider(time, normalX, normalY, brick, depth = 0, paddleSpeed = null) {
      if (time < -TIME_EPSILON || time > seconds + TIME_EPSILON) return;
      time = Math.max(0, Math.min(time, seconds));
      if (time > earliest + TIME_EPSILON) return;
      if (time < earliest - TIME_EPSILON) contacts = [];
      earliest = Math.min(earliest, time);
      contacts.push({ normalX, normalY, brick, depth, paddleSpeed });
    }

    if (dx < 0) consider((radius - x) / dx, 1, 0);
    if (dx > 0) consider((width - radius - x) / dx, -1, 0);
    if (dy < 0) consider((radius - y) / dy, 0, 1);
    // Reject bricks outside the swept bounds before testing faces and corners.
    const endX = x + dx * seconds;
    const endY = y + dy * seconds;
    const minX = Math.min(x, endX) - radius - POSITION_EPSILON;
    const maxX = Math.max(x, endX) + radius + POSITION_EPSILON;
    const minY = Math.min(y, endY) - radius - POSITION_EPSILON;
    const maxY = Math.max(y, endY) + radius + POSITION_EPSILON;
    for (const brick of bricks) {
      const { x: left, y: top } = brick;
      const right = left + brick.width;
      const bottom = top + brick.height;
      if (maxX < left || minX > right || maxY < top || minY > bottom || hitBricks.has(brick)) {
        continue;
      }
      sweepRectangle(ball, { left, right, top, bottom },
        (time, nx, ny, depth) => consider(time, nx, ny, brick, depth));
    }

    if (paddleMotion && maxY >= paddleMotion.top && minY <= paddleMotion.bottom) {
      const { leftSpeed, rightSpeed, top, bottom } = paddleMotion;
      const left = paddleMotion.left + leftSpeed * elapsed;
      const right = paddleMotion.right + rightSpeed * elapsed;
      if (maxX >= Math.min(left, left + leftSpeed * seconds) &&
          minX <= Math.max(right, right + rightSpeed * seconds)) {
        sweepRectangle(ball, { left, right, top, bottom },
          (time, nx, ny, depth, surfaceSpeed) => consider(time, nx, ny, null, depth, surfaceSpeed),
          paddleMotion);
      }
    }

    return { time: earliest, contacts };
  }

  function resolveImpact(ball, contacts, hitBricks) {
    const incomingX = ball.dx;
    const incomingY = ball.dy;
    let firstNormal;
    let independentNormals = false;
    let paddleContact;

    for (const { normalX, normalY, brick, depth, paddleSpeed } of contacts) {
      ball.x += normalX * depth;
      ball.y += normalY * depth;
      if (paddleSpeed !== null) {
        paddleContact ??= { normalX, normalY, paddleSpeed };
        continue;
      }
      if (brick) hitBricks.add(brick);

      // A separating overlap can still break a brick. Only incoming
      // contacts affect velocity, and a shared normal counts once.
      if (incomingX * normalX + incomingY * normalY >= 0) continue;
      if (!firstNormal) {
        firstNormal = { x: normalX, y: normalY };
      } else if (firstNormal.x * normalX + firstNormal.y * normalY < 1 - POSITION_EPSILON) {
        independentNormals = true;
      }
    }

    if (independentNormals) {
      // Two independent contact normals span the plane. Reversing velocity
      // reverses its normal component at both surfaces without adding speed.
      ball.dx = -incomingX;
      ball.dy = -incomingY;
    } else if (firstNormal) {
      const { x, y } = firstNormal;
      const projection = incomingX * x + incomingY * y;
      ball.dx -= 2 * projection * x;
      ball.dy -= 2 * projection * y;
    }

    if (paddleContact) bounceFromPaddle(ball, paddleContact);
  }

  function bounceFromPaddle(ball, { normalX, normalY, paddleSpeed }) {
    const approach = (ball.dx - paddleSpeed) * normalX + ball.dy * normalY;
    if (approach >= 0) return;

    // Reflect relative to the moving surface, then retain the paddle's
    // horizontal influence and the ball's configured gameplay speed.
    ball.dx += paddleSpeed * 0.2 - 2 * approach * normalX;
    ball.dy -= 2 * approach * normalY;
    ball.normalizeSpeed();

    // A fast-moving edge can overtake the normalized ball. Adjust only
    // its normal component so it still leaves the surface this step.
    const separation = (ball.dx - paddleSpeed) * normalX + ball.dy * normalY;
    if (separation <= 0) {
      ball.dx += (POSITION_EPSILON - separation) * normalX;
      ball.dy += (POSITION_EPSILON - separation) * normalY;
    }
  }

  Breakout.advanceBallWithCollisions = function (ball, bricks, width, seconds, paddleMotion) {
    const hitBricks = new Set();

    // Recover if a ball starts outside the solid walls. The bottom stays open.
    ball.x = Math.max(ball.radius, Math.min(width - ball.radius, ball.x));
    ball.y = Math.max(ball.radius, ball.y);

    let elapsed = 0;
    for (let impact = 0; seconds > 0 && impact < MAX_IMPACTS_PER_STEP; impact++) {
      const { time, contacts } = findImpact(ball, bricks, width, seconds, hitBricks, paddleMotion, elapsed);
      if (!contacts.length) {
        advance(ball, seconds);
        break;
      }

      advance(ball, time);
      elapsed += time;
      seconds -= time;
      resolveImpact(ball, contacts, hitBricks);
    }

    // If the impact limit is reached, leave the ball at the last contact.
    // Advancing unchecked could send it through a wall or another brick.
    return [...hitBricks];
  };
})();
