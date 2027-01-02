/** Workspace mark: a tarot card. Replaces mr-mak's pig-nose logo. */
export default function Logo({ size = 64 }: { size?: number }) {
  return <img className="mak-logo" src="/logo.svg" width={size} height={size} alt="" aria-hidden="true" draggable={false} style={{ display: 'block', flexShrink: 0, objectFit: 'contain' }} />
}
