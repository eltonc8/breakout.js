import {CONFIG} from '../game/config.js';
import type {CircularElement} from '../entities/circle.js';
import type {Brick} from '../entities/brick.js';
import type {PowerUp} from '../entities/power-up.js';
import type {Aim, RenderSample} from '../game/types.js';
interface Rectangle {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export interface PaddleMotion extends Rectangle {
  leftSpeed: number;
  rightSpeed: number;
}
interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}
interface Sweep extends Aim {
  radius: number;
}
interface Contact {
  normalX: number;
  normalY: number;
  brick: Brick | null;
  depth: number;
  paddleSpeed: number | null;
}
type ReportContact = (
  time: number,
  normalX: number,
  normalY: number,
  depth: number,
  surfaceSpeed: number,
) => void;
const TIME_EPSILON = 1e-9; // Seconds, for contacts at a step boundary or at the same time.
const POSITION_EPSILON = 1e-7; // Pixels, for face endpoints and corner quadrants.
const MAX_IMPACTS_PER_STEP = 16;

function advanceBallPosition(ball: CircularElement, seconds: number) {
  ball.x += ball.dx * seconds;
  ball.y += ball.dy * seconds;
}

// The closest point on the rectangle gives the escape direction unless
// the ball's center is inside. In that case it exits by the nearest face.
function reportInitialRectangleOverlap(
  ball: Sweep,
  rect: Rectangle,
  reportContact: ReportContact,
  leftSpeed: number,
  rightSpeed: number,
) {
  const {x, y, radius} = ball;
  const {left, right, top, bottom} = rect;
  const offsetX = x - Math.max(left, Math.min(right, x));
  const offsetY = y - Math.max(top, Math.min(bottom, y));
  const distanceSquared = offsetX * offsetX + offsetY * offsetY;
  if (distanceSquared >= (radius - POSITION_EPSILON) ** 2) return false;

  const centerSpeed = (leftSpeed + rightSpeed) / 2;
  if (distanceSquared > 0) {
    const distance = Math.sqrt(distanceSquared);
    const surfaceSpeed = offsetX < 0 ? leftSpeed : offsetX > 0 ? rightSpeed : centerSpeed;
    reportContact(0, offsetX / distance, offsetY / distance, radius - distance, surfaceSpeed);
  } else {
    const distancesToFaces = [x - left, right - x, y - top, bottom - y];
    const distance = Math.min(...distancesToFaces);
    const face = distancesToFaces.indexOf(distance);
    const normalX = [-1, 1, 0, 0][face];
    const normalY = [0, 0, -1, 1][face];
    const surfaceSpeed = [leftSpeed, rightSpeed, centerSpeed, centerSpeed][face];
    reportContact(0, normalX, normalY, radius + distance, surfaceSpeed);
  }
  return true;
}

// Sweep the ball center against the rectangle expanded by the ball's
// radius. Faces give line contacts and rounded corners give circle
// contacts. A stationary brick has zero speed at both edges.
function sweepBallAgainstRectangle(
  ball: Sweep,
  rect: Rectangle,
  reportContact: ReportContact,
  motion: PaddleMotion | null = null,
) {
  const {x, y, dx, dy, radius} = ball;
  const {left, right, top, bottom} = rect;
  const leftSpeed = motion?.leftSpeed ?? 0;
  const rightSpeed = motion?.rightSpeed ?? 0;
  if (reportInitialRectangleOverlap(ball, rect, reportContact, leftSpeed, rightSpeed)) return;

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
        reportContact(time, sideX, 0, 0, surfaceSpeed);
      }
    }

    for (const sideY of [-1, 1]) {
      const cornerY = sideY < 0 ? top : bottom;
      const contact = findRoundedCornerContact(ball, faceX, cornerY, sideX, sideY, relativeX);
      if (contact) {
        const {time, normalX, normalY} = contact;
        reportContact(time, normalX, normalY, 0, surfaceSpeed);
      }
    }
  }

  if (dy !== 0) {
    const normalY = -Math.sign(dy);
    const faceY = dy > 0 ? top : bottom;
    const time = (faceY + normalY * radius - y) / dy;
    const hitX = x + dx * time;
    if (
      hitX >= left + leftSpeed * time - POSITION_EPSILON &&
      hitX <= right + rightSpeed * time + POSITION_EPSILON
    ) {
      reportContact(time, 0, normalY, 0, (leftSpeed + rightSpeed) / 2);
    }
  }
}

// Solve the contact time in the moving corner's frame. Only the arc in
// its outward-facing quadrant belongs to the rectangle's boundary.
function findRoundedCornerContact(
  ball: Sweep,
  cornerX: number,
  cornerY: number,
  sideX: number,
  sideY: number,
  relativeX: number,
) {
  const fromX = ball.x - cornerX;
  const fromY = ball.y - cornerY;
  const speedSquared = relativeX * relativeX + ball.dy * ball.dy;
  const dot = fromX * relativeX + fromY * ball.dy;
  const gap = fromX * fromX + fromY * fromY - ball.radius * ball.radius;
  const discriminant = dot * dot - speedSquared * gap;
  if (dot >= 0 || discriminant <= 0) return null;

  // This form avoids subtracting nearly equal terms near contact.
  const time = Math.max(0, gap) / (-dot + Math.sqrt(discriminant));
  const hitX = fromX + relativeX * time;
  const hitY = fromY + ball.dy * time;
  if (hitX * sideX < -POSITION_EPSILON || hitY * sideY < -POSITION_EPSILON) return null;

  const length = Math.hypot(hitX, hitY);
  return {time, normalX: hitX / length, normalY: hitY / length};
}

// Interpolate the paddle to the start of this part of the step before
// sweeping again. Each prior bounce consumes time for both objects.
function sweepBallAgainstPaddle(
  ball: Sweep,
  paddleMotion: PaddleMotion,
  elapsed: number,
  remainingSeconds: number,
  bounds: Bounds,
  reportContact: ReportContact,
) {
  const {leftSpeed, rightSpeed, top, bottom} = paddleMotion;
  if (bounds.maxY < top || bounds.minY > bottom) return;

  const left = paddleMotion.left + leftSpeed * elapsed;
  const right = paddleMotion.right + rightSpeed * elapsed;
  if (
    bounds.maxX < Math.min(left, left + leftSpeed * remainingSeconds) ||
    bounds.minX > Math.max(right, right + rightSpeed * remainingSeconds)
  )
    return;

  sweepBallAgainstRectangle(ball, {left, right, top, bottom}, reportContact, paddleMotion);
}

// The sagitta of a constant-acceleration trajectory relative to its
// endpoint chord is |g| * dt² / 8 at the midpoint. Subdivide until the
// geometric error is below this tolerance, measured in pixels.
const MAX_POWER_UP_CHORD_ERROR_PX = 0.005;

/**
 * Checks whether an accelerating drop intersects the moving paddle.
 *
 * Uses short chords of the parabolic trajectory and the same rounded
 * rectangle sweep used for balls. This avoids solving quartic corner
 * equations. The result is a geometric approximation; no velocity or
 * position is mutated and no reflection is performed.
 */
export function powerUpTouchesPaddle(
  powerUp: PowerUp,
  movementSeconds: number,
  paddleMotion: PaddleMotion | null,
) {
  if (!paddleMotion || movementSeconds <= 0) {
    return false;
  }

  // Reject drops that never reach the paddle's vertical range. This
  // cheap test avoids most chord allocations and collision searches.
  if (!powerUpReachesPaddleHeight(powerUp, movementSeconds, paddleMotion)) {
    return false;
  }

  // A constant-acceleration parabola deviates most from its chord at
  // the midpoint: error = |gravity| * segmentSeconds^2 / 8.
  const segmentCount = Math.max(
    1,
    Math.ceil(
      movementSeconds *
        Math.sqrt(Math.abs(powerUp.gravity) / (8 * MAX_POWER_UP_CHORD_ERROR_PX)),
    ),
  );
  const segmentSeconds = movementSeconds / segmentCount;

  for (let segment = 0; segment < segmentCount; segment++) {
    const elapsedSeconds = segment * segmentSeconds;
    if (powerUpChordTouchesPaddle(powerUp, paddleMotion, elapsedSeconds, segmentSeconds)) {
      return true;
    }
  }
  return false;
}

// Both movement and collision detection use the same kinematic model.
function powerUpPositionAt(powerUp: PowerUp, movementSeconds: number) {
  return powerUp.positionAfter(movementSeconds);
}

function powerUpReachesPaddleHeight(
  powerUp: PowerUp,
  movementSeconds: number,
  paddleMotion: PaddleMotion,
) {
  const {y, dy, radius, gravity} = powerUp;
  const endY = powerUpPositionAt(powerUp, movementSeconds).y;

  // Include a turning point if the vertical velocity changes sign
  // during the step, rather than relying on endpoints alone.
  const apexSeconds = gravity ? -dy / gravity : -1;
  const apexY =
    apexSeconds > 0 && apexSeconds < movementSeconds
      ? powerUpPositionAt(powerUp, apexSeconds).y
      : y;
  return (
    Math.max(y, endY, apexY) + radius >= paddleMotion.top &&
    Math.min(y, endY, apexY) - radius <= paddleMotion.bottom
  );
}

// Sweep one chord against the paddle at the corresponding time.
function powerUpChordTouchesPaddle(
  powerUp: PowerUp,
  paddleMotion: PaddleMotion,
  elapsedSeconds: number,
  segmentSeconds: number,
) {
  const start = powerUpPositionAt(powerUp, elapsedSeconds);
  const end = powerUpPositionAt(powerUp, elapsedSeconds + segmentSeconds);
  const radius = powerUp.radius;
  const chord = {
    ...start,
    radius,
    dx: (end.x - start.x) / segmentSeconds,
    dy: (end.y - start.y) / segmentSeconds,
  };
  const bounds = {
    minX: Math.min(start.x, end.x) - radius,
    maxX: Math.max(start.x, end.x) + radius,
    minY: Math.min(start.y, end.y) - radius,
    maxY: Math.max(start.y, end.y) + radius,
  };

  let caught = false;
  sweepBallAgainstPaddle(chord, paddleMotion, elapsedSeconds, segmentSeconds, bounds, time => {
    if (time >= -TIME_EPSILON && time <= segmentSeconds + TIME_EPSILON) {
      caught = true;
    }
  });
  return caught;
}

// Compare wall, brick and paddle contacts on the same timeline. Retain
// ties so two surfaces reached together can be resolved as one impact.
function findEarliestImpact(
  ball: CircularElement,
  bricks: Brick[],
  width: number,
  seconds: number,
  hitBricks: Set<Brick>,
  paddleMotion: PaddleMotion | null,
  elapsed: number,
) {
  const {x, y, dx, dy, radius} = ball;
  let earliest = Infinity;
  let contacts: Contact[] = [];

  function consider(
    time: number,
    normalX: number,
    normalY: number,
    brick: Brick | null = null,
    depth = 0,
    paddleSpeed: number | null = null,
  ) {
    if (time < -TIME_EPSILON || time > seconds + TIME_EPSILON) return;
    time = Math.max(0, Math.min(time, seconds));
    if (time > earliest + TIME_EPSILON) return;
    if (time < earliest - TIME_EPSILON) contacts = [];
    earliest = Math.min(earliest, time);
    contacts.push({normalX, normalY, brick, depth, paddleSpeed});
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
    const {x: left, y: top} = brick;
    const right = left + brick.width;
    const bottom = top + brick.height;
    if (maxX < left || minX > right || maxY < top || minY > bottom || hitBricks.has(brick)) {
      continue;
    }
    sweepBallAgainstRectangle(ball, {left, right, top, bottom}, (time, nx, ny, depth) =>
      consider(time, nx, ny, brick, depth),
    );
  }

  if (paddleMotion) {
    sweepBallAgainstPaddle(
      ball,
      paddleMotion,
      elapsed,
      seconds,
      {minX, maxX, minY, maxY},
      (time, nx, ny, depth, surfaceSpeed) => consider(time, nx, ny, null, depth, surfaceSpeed),
    );
  }

  return {time: earliest, contacts};
}

function resolveImpact(ball: CircularElement, contacts: Contact[], hitBricks: Set<Brick>) {
  const incomingX = ball.dx;
  const incomingY = ball.dy;
  let firstNormal;
  let independentNormals = false;
  let paddleContact;

  for (const {normalX, normalY, brick, depth, paddleSpeed} of contacts) {
    ball.x += normalX * depth;
    ball.y += normalY * depth;
    if (paddleSpeed !== null) {
      paddleContact ??= {normalX, normalY, paddleSpeed};
      continue;
    }
    if (brick) hitBricks.add(brick);

    // A separating overlap can still break a brick. Only incoming
    // contacts affect velocity, and a shared normal counts once.
    if (incomingX * normalX + incomingY * normalY >= 0) continue;
    if (!firstNormal) {
      firstNormal = {x: normalX, y: normalY};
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
    const {x, y} = firstNormal;
    const projection = incomingX * x + incomingY * y;
    ball.dx -= 2 * projection * x;
    ball.dy -= 2 * projection * y;
  }

  if (paddleContact) bounceFromPaddle(ball, paddleContact);
}

function bounceFromPaddle(
  ball: CircularElement,
  {normalX, normalY, paddleSpeed}: {normalX: number; normalY: number; paddleSpeed: number},
) {
  const approach = (ball.dx - paddleSpeed) * normalX + ball.dy * normalY;
  if (approach >= 0) return;

  // Reflect relative to the moving surface, then retain the paddle's
  // horizontal influence and the ball's configured gameplay speed.
  ball.dx += paddleSpeed * CONFIG.ball.paddleMomentumTransfer - 2 * approach * normalX;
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

// Advance one ball through its allotted movement time and return the
// bricks hit, in contact order. The game applies scoring and drops.
export function advanceBallWithCollisions(
  ball: CircularElement,
  bricks: Brick[],
  width: number,
  seconds: number,
  paddleMotion: PaddleMotion | null,
  renderHistory: RenderSample | undefined,
) {
  const hitBricks = new Set<Brick>();

  // Recover if a ball starts outside the solid walls. The bottom stays open.
  ball.x = Math.max(ball.radius, Math.min(width - ball.radius, ball.x));
  ball.y = Math.max(ball.radius, ball.y);

  // Preserve the actual contact locations for rendering. Interpolating
  // only the endpoints would visually cut corners or miss a wall bounce.
  if (renderHistory) {
    renderHistory.duration = seconds;
    renderHistory.path = [{time: 0, x: ball.x, y: ball.y}];
  }
  function recordPosition(time: number) {
    if (renderHistory) renderHistory.path?.push({time, x: ball.x, y: ball.y});
  }

  let elapsed = 0;
  for (let impact = 0; seconds > 0 && impact < MAX_IMPACTS_PER_STEP; impact++) {
    const {time, contacts} = findEarliestImpact(
      ball,
      bricks,
      width,
      seconds,
      hitBricks,
      paddleMotion,
      elapsed,
    );
    if (!contacts.length) {
      advanceBallPosition(ball, seconds);
      recordPosition(elapsed + seconds);
      break;
    }

    advanceBallPosition(ball, time);
    elapsed += time;
    seconds -= time;
    recordPosition(elapsed);
    resolveImpact(ball, contacts, hitBricks);
    recordPosition(elapsed);
  }

  // If the impact limit is reached, leave the ball at the last contact.
  // Advancing unchecked could send it through a wall or another brick.
  return [...hitBricks];
}
