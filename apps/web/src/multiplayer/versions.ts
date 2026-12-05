type VersionedMatch = { roomId: string; matchId: string; version: number };
type VersionedRoom = { id: string; revision: number };

function sameMatch(current: VersionedMatch, incoming: VersionedMatch) {
  return current.roomId === incoming.roomId && current.matchId === incoming.matchId;
}

export function batchDisposition(current: VersionedMatch | null, incoming: VersionedMatch): 'ignore' | 'gap' | 'apply' {
  if (!current) return 'gap';
  if (!sameMatch(current, incoming) || incoming.version <= current.version) return 'ignore';
  return incoming.version === current.version + 1 ? 'apply' : 'gap';
}

export function shouldReplaceSnapshot(current: VersionedMatch | null, incoming: VersionedMatch) {
  return !current || (sameMatch(current, incoming) && incoming.version >= current.version);
}

export function shouldReplaceRoom(current: VersionedRoom | null, incoming: VersionedRoom) {
  return !current || (current.id === incoming.id && incoming.revision >= current.revision);
}
