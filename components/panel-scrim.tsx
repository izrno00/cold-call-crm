/**
 * Dims the side panel under a pop-up opened from it. Base UI gives a nested
 * dialog no backdrop, so the panel would stay bright and clickable. Render it
 * in the panel, next to the open pop-up. Same look as the overlays in
 * components/ui.
 */
export function PanelScrim({ onClick }: { onClick?: () => void }) {
  return (
    <div
      aria-hidden
      className="fixed inset-0 z-10 animate-in bg-black/30 fade-in-0"
      onClick={onClick}
    />
  )
}
