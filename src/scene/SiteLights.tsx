/**
 * The one sky (bible 06). A warm key from high south-east, a cool weaker fill
 * from the north-west, a generous ambient because a drawing is never
 * underexposed. There are no other lights, no per-room rigs, and the sun never
 * moves — rooms differ by architecture, not by lighting.
 *
 * Intensities are balanced for the flat (untone-mapped) pipeline so that upward
 * faces sit just under clip and authored values survive to screen.
 */
export function SiteLights() {
  return (
    <>
      <ambientLight intensity={0.62} />
      <directionalLight position={[8, 14, 6]} intensity={0.66} castShadow={false} />
      <directionalLight position={[-6, 8, -4]} intensity={0.22} />
    </>
  );
}
