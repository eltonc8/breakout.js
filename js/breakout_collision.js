(() => {
  const TIME_EPSILON = 1e-9; // Seconds, for contacts at a step boundary or at the same time.
  const POSITION_EPSILON = 1e-7; // Pixels, for face endpoints and corner quadrants.
  const MAX_IMPACTS_PER_STEP = 16;

  function advance(ball, seconds) {
    ball.x += ball.dx * seconds;
    ball.y += ball.dy * seconds;
  }

  function sweepBrick(ball, brick, consider) {
    const { x, y, dx, dy, radius } = ball;
    const left = brick.x;
    const right = left + brick.width;
    const top = brick.y;
    const bottom = top + brick.height;
    const offsetX = x - Math.max(left, Math.min(right, x));
    const offsetY = y - Math.max(top, Math.min(bottom, y));
    const distance = Math.hypot(offsetX, offsetY);
    if (distance < radius - POSITION_EPSILON) {
      if (distance > 0) {
        consider(0, offsetX / distance, offsetY / distance, brick, radius - distance);
      } else {
        // A center inside the rectangle has no closest-point normal.
        // Push it through the nearest face, including the ball's radius.
        const distances = [x - left, right - x, y - top, bottom - y];
        const nearest = Math.min(...distances);
        const face = distances.indexOf(nearest);
        consider(0, [-1, 1, 0, 0][face], [0, 0, -1, 1][face], brick, radius + nearest);
      }
      return;
    }

    // Each flat face is offset by the radius but keeps its original span.
    if (dx !== 0) {
      const normalX = -Math.sign(dx);
      const faceX = dx > 0 ? left : right;
      const time = (faceX + normalX * radius - x) / dx;
      const hitY = y + dy * time;
      if (hitY >= top - POSITION_EPSILON && hitY <= bottom + POSITION_EPSILON) {
        consider(time, normalX, 0, brick);
      }
    }
    if (dy !== 0) {
      const normalY = -Math.sign(dy);
      const faceY = dy > 0 ? top : bottom;
      const time = (faceY + normalY * radius - y) / dy;
      const hitX = x + dx * time;
      if (hitX >= left - POSITION_EPSILON && hitX <= right + POSITION_EPSILON) {
        consider(time, 0, normalY, brick);
      }
    }

    // Solve the ray-circle equation for each rounded corner. A root belongs
    // to the corner only if the contact is in its outward-facing quadrant.
    const speedSquared = dx * dx + dy * dy;
    for (const sideX of [-1, 1]) {
      for (const sideY of [-1, 1]) {
        const fromX = x - (sideX < 0 ? left : right);
        const fromY = y - (sideY < 0 ? top : bottom);
        const dot = fromX * dx + fromY * dy;
        const gap = fromX * fromX + fromY * fromY - radius * radius;
        const discriminant = dot * dot - speedSquared * gap;
        if (dot >= 0 || discriminant <= 0) continue;

        // This form avoids subtracting nearly equal terms near contact.
        const time = Math.max(0, gap) / (-dot + Math.sqrt(discriminant));
        const hitX = fromX + dx * time;
        const hitY = fromY + dy * time;
        if (hitX * sideX < -POSITION_EPSILON || hitY * sideY < -POSITION_EPSILON) continue;

        const length = Math.hypot(hitX, hitY);
        consider(time, hitX / length, hitY / length, brick);
      }
    }
  }

  function findImpact(ball, bricks, width, seconds) {
    const { x, y, dx, dy, radius } = ball;
    let earliest = Infinity;
    let contacts = [];

    function consider(time, normalX, normalY, brick, depth = 0) {
      if (time < -TIME_EPSILON || time > seconds + TIME_EPSILON) return;
      time = Math.max(0, Math.min(time, seconds));
      if (time > earliest + TIME_EPSILON) return;
      if (time < earliest - TIME_EPSILON) contacts = [];
      earliest = Math.min(earliest, time);
      contacts.push({ normalX, normalY, brick, depth });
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
      if (maxX < brick.x || minX > brick.x + brick.width ||
          maxY < brick.y || minY > brick.y + brick.height) continue;
      sweepBrick(ball, brick, consider);
    }

    return { time: earliest, contacts };
  }

  function resolveImpact(ball, contacts, hitBricks) {
    const incomingX = ball.dx;
    const incomingY = ball.dy;
    let firstNormal;
    let independentNormals = false;
    const clearedBricks = new Set();

    for (const { normalX, normalY, brick, depth } of contacts) {
      ball.x += normalX * depth;
      ball.y += normalY * depth;
      if (brick) clearedBricks.add(brick);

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

    for (const brick of clearedBricks) hitBricks.add(brick);
  }

  Breakout.advanceBallWithCollisions = function (ball, bricks, width, seconds) {
    const hitBricks = new Set();

    // Recover from an overlap left by the discrete paddle, or a ball
    // initialized outside the solid walls. The bottom stays open.
    ball.x = Math.max(ball.radius, Math.min(width - ball.radius, ball.x));
    ball.y = Math.max(ball.radius, ball.y);

    for (let impact = 0; seconds > 0 && impact < MAX_IMPACTS_PER_STEP; impact++) {
      const remainingBricks = hitBricks.size ? bricks.filter(brick => !hitBricks.has(brick)) : bricks;
      const { time, contacts } = findImpact(ball, remainingBricks, width, seconds);
      if (!contacts.length) {
        advance(ball, seconds);
        break;
      }

      advance(ball, time);
      seconds -= time;
      resolveImpact(ball, contacts, hitBricks);
    }

    // If the impact limit is reached, leave the ball at the last contact.
    // Advancing unchecked could send it through a wall or another brick.
    return [...hitBricks];
  };
})();
