// Rigid bodies on Jolt (MIT): the map's boxes as static bodies, props and rubble as dynamic ones, soldiers as kinematic capsules (a rolling
// barrel stops against you instead of ending up inside you). Plain numbers in and out, no three.js, so it runs under node for the tests.
// Bodies are Jolt Body handles; metres, y up, like the game.
const STATIC = 0, MOVING = 1;

export function makeWorld(J) {
  const s = new J.JoltSettings(), pairs = new J.ObjectLayerPairFilterTable(2), bp = new J.BroadPhaseLayerInterfaceTable(2, 2);
  pairs.EnableCollision(STATIC, MOVING); pairs.EnableCollision(MOVING, MOVING);
  bp.MapObjectToBroadPhaseLayer(STATIC, new J.BroadPhaseLayer(0)); bp.MapObjectToBroadPhaseLayer(MOVING, new J.BroadPhaseLayer(1));
  s.mObjectLayerPairFilter = pairs; s.mBroadPhaseLayerInterface = bp;
  s.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(bp, 2, pairs, 2);
  const jolt = new J.JoltInterface(s); J.destroy(s);
  const bi = jolt.GetPhysicsSystem().GetBodyInterface();
  const v = new J.Vec3(0, 0, 0), v2 = new J.Vec3(0, 0, 0), r = new J.RVec3(0, 0, 0), q = new J.Quat(0, 0, 0, 1); // scratch (Jolt objects are manual memory)
  const R = (x, y, z) => { r.Set(x, y, z); return r; }, V = (x, y, z) => { v.Set(x, y, z); return v; };

  function add(shape, [x, y, z], type, layer, o = {}) {
    const cs = new J.BodyCreationSettings(shape, R(x, y, z), q, type, layer);
    if (o.mass) { cs.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia; cs.mMassPropertiesOverride.mMass = o.mass; }
    cs.mFriction = o.friction ?? .6; cs.mRestitution = o.bounce ?? .1; cs.mLinearDamping = o.lin ?? .1; cs.mAngularDamping = o.ang ?? .3;
    const b = bi.CreateBody(cs); J.destroy(cs);
    bi.AddBody(b.GetID(), type === J.EMotionType_Static ? J.EActivation_DontActivate : J.EActivation_Activate); return b;
  }
  return {
    box(min, max) { // a static map box (axis aligned, like the game's collision boxes)
      return add(new J.BoxShape(V((max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2), .01), [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], J.EMotionType_Static, STATIC);
    },
    cylinder(at, radius, half, o) { return add(new J.CylinderShape(half, radius, .03), at, J.EMotionType_Dynamic, MOVING, o); },
    chunk(at, [hx, hy, hz], o) { return add(new J.BoxShape(V(hx, hy, hz), Math.min(hx, hy, hz) * .2), at, J.EMotionType_Dynamic, MOVING, o); },
    capsule(at, radius, half) { return add(new J.CapsuleShape(half, radius), at, J.EMotionType_Kinematic, MOVING); },
    moveTo(b, [x, y, z], dt) { bi.MoveKinematic(b.GetID(), R(x, y, z), q, dt); },
    place(b, [x, y, z], [qx, qy, qz, qw] = [0, 0, 0, 1]) { // teleport and stop (a new round puts the props back)
      const qq = new J.Quat(qx, qy, qz, qw); bi.SetPositionAndRotation(b.GetID(), R(x, y, z), qq, J.EActivation_DontActivate); J.destroy(qq);
      bi.SetLinearAndAngularVelocity(b.GetID(), V(0, 0, 0), (v2.Set(0, 0, 0), v2));
    },
    setVel(b, [x, y, z], [ax, ay, az] = [0, 0, 0]) { v2.Set(ax, ay, az); bi.SetLinearAndAngularVelocity(b.GetID(), V(x, y, z), v2); bi.ActivateBody(b.GetID()); },
    push(b, [ix, iy, iz], [px, py, pz]) { bi.AddImpulse(b.GetID(), V(ix, iy, iz), R(px, py, pz)); }, // N·s at a world point (an off-centre hit spins it)
    read(b, p, rot) { const a = b.GetPosition(), o = b.GetRotation(); p[0] = a.GetX(); p[1] = a.GetY(); p[2] = a.GetZ(); rot[0] = o.GetX(); rot[1] = o.GetY(); rot[2] = o.GetZ(); rot[3] = o.GetW(); },
    bounds(b, min, max) { const a = b.GetWorldSpaceBounds(), lo = a.mMin, hi = a.mMax; min.set(lo.GetX(), lo.GetY(), lo.GetZ()); max.set(hi.GetX(), hi.GetY(), hi.GetZ()); },
    awake: b => b.IsActive(),
    remove(b) { const id = b.GetID(); bi.RemoveBody(id); bi.DestroyBody(id); },
    step(dt) { jolt.Step(dt, dt > 1 / 55 ? 2 : 1); },
  };
}
