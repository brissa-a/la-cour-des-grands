export function PhotosSwitch({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="photos-switch" role="switch" aria-checked={on} title="Montrer la photo de chaque député dans son point" onClick={onToggle}>
      <span className="switch-track" aria-hidden="true">
        <span className="switch-knob" />
      </span>
      Photos des députés
    </button>
  )
}
