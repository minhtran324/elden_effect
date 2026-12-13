const TREE_HANG_DURATION = 30_000;

// Branch positions in the Christmas tree PNG, listed in an order that spreads the first gifts.
const TREE_GIFT_BRANCHES = [
  [.48, .34], [.69, .64], [.31, .73], [.61, .42], [.45, .86], [.42, .50], [.77, .78],
  [.49, .24], [.22, .81], [.56, .57], [.61, .88], [.29, .55], [.73, .55], [.42, .66],
  [.82, .87], [.38, .30], [.60, .69], [.34, .87], [.53, .46], [.83, .77], [.49, .77],
  [.25, .68], [.70, .47], [.56, .32], [.70, .83], [.35, .61], [.50, .59], [.17, .87],
  [.80, .68], [.32, .45], [.61, .77], [.48, .91], [.54, .21], [.39, .77], [.73, .91],
  [.49, .43], [.68, .57], [.19, .74], [.88, .87], [.55, .83], [.29, .92], [.59, .50]
];

function isChristmasTree(style) {
  return style === 'christmas_tree';
}

function treeGiftRadius(radius, geom) {
  return Math.min(Math.max(4, geom.w * .09), Math.max(geom.w * .032, radius * 1.45));
}

function startTreeGiftHang(gifts, radius, geom, now) {
  const occupancy = new Uint16Array(TREE_GIFT_BRANCHES.length);
  for (const body of gifts) {
    if (body.treeHang) occupancy[body.treeHang.slot]++;
  }
  const large = radius > geom.w * .05;
  let slot = 0;
  let best = Infinity;
  for (let i = 0; i < occupancy.length; i++) {
    const branchY = TREE_GIFT_BRANCHES[i][1];
    const score = occupancy[i] + (large && branchY < .49 ? .5 : 0);
    if (score >= best) continue;
    best = score;
    slot = i;
    if (score === 0) break;
  }
  return { slot, startedAt: now };
}

function restoreTreeGiftHang(slot, startedAt) {
  if (!Number.isInteger(slot) || !TREE_GIFT_BRANCHES[slot] || !Number.isFinite(startedAt) || startedAt < 0) return null;
  return { slot, startedAt };
}

function treeGiftFrame(hang, maxRadius, geom, now, sway = true) {
  const elapsed = Math.max(0, now - hang.startedAt);
  const progress = Math.min(1, elapsed / TREE_HANG_DURATION);
  const radius = maxRadius * (.46 + progress * .54);
  const [u, v] = TREE_GIFT_BRANCHES[hang.slot];
  const anchorX = geom.imgX + u * geom.w;
  const anchorY = geom.imgY + v * geom.h;
  const angle = sway ? Math.sin(elapsed / 740 + hang.slot * 1.7) * .12 : 0;
  const length = radius + Math.max(2, geom.w * .012);
  return {
    anchorX, anchorY, radius, angle,
    x: anchorX + Math.sin(angle) * length,
    y: anchorY + Math.cos(angle) * length
  };
}

function dropTreeGiftBody(world, body, frame) {
  delete body.treeHang;
  Matter.Body.setPosition(body, frame);
  Matter.Body.setAngle(body, frame.angle);
  Matter.Body.setVelocity(body, { x: 0, y: 0 });
  Matter.Body.setAngularVelocity(body, 0);
  Matter.World.add(world, body);
}

function drawTreeGiftThread(ctx, frame) {
  ctx.save();
  ctx.strokeStyle = '#edca81';
  ctx.lineWidth = Math.max(1, frame.radius * .055);
  ctx.beginPath();
  ctx.moveTo(frame.anchorX, frame.anchorY);
  ctx.lineTo(frame.x, frame.y);
  ctx.stroke();
  ctx.restore();
}
