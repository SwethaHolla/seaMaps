export function formatSeenBy(seenNames: string[], otherMemberCount: number): string {
  if (otherMemberCount <= 0 || seenNames.length === 0) {
    return '';
  }
  if (seenNames.length >= otherMemberCount) {
    return 'Seen by everyone';
  }
  if (seenNames.length === 1) {
    return `Seen by ${seenNames[0]}`;
  }
  if (seenNames.length === 2) {
    return `Seen by ${seenNames[0]} and ${seenNames[1]}`;
  }
  return `Seen by ${seenNames[0]}, ${seenNames[1]} and ${seenNames.length - 2} others`;
}
