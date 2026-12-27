/**
 * GCP-053: a party that books several rooms together is shared out ONCE. It used to be sent to every room, so two rooms for a party
 * of six were priced and recorded for ten or twelve people, with the extra-guest amount in both.
 */

/**
 * `caps` is the most guests each picked room takes; `caps[0]` is the room the guest started from. Every room gets 1 guest, then each
 * next guest goes to the room with the fewest so far that still has space (tie: the earlier room).
 * Null when a room takes nobody, or the rooms together cannot hold the party.
 */
export function splitPartyAcrossRooms(party: number, caps: number[]): number[] | null {
  if (caps.length === 0 || caps.some((cap) => !(cap >= 1))) return null;
  if (party > caps.reduce((sum, cap) => sum + Math.floor(cap), 0)) return null;
  const shares = caps.map(() => 1);
  for (let placed = caps.length; placed < party; placed += 1) {
    let next = -1;
    for (let i = 0; i < caps.length; i += 1) {
      if (shares[i] >= Math.floor(caps[i])) continue;
      if (next < 0 || shares[i] < shares[next]) next = i;
    }
    shares[next] += 1;
  }
  return shares;
}

/**
 * Dorm beds, sold one by one: the dorm the guest started from holds `anchorBeds`, and the further rooms take the rest in the order
 * they were picked. A room picked when everyone already has a bed gets 1 bed. Returns the further rooms' beds only.
 */
export function splitDormBeds(party: number, anchorBeds: number, extraCaps: number[]): number[] {
  let left = Math.max(0, party - anchorBeds);
  return extraCaps.map((cap) => {
    const take = left > 0 ? Math.max(1, Math.min(Math.floor(cap), left)) : 1;
    left = Math.max(0, left - take);
    return take;
  });
}
