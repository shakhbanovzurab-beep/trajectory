// tweaks-panel.jsx — minimal stub for landing tweaks panel.
// The full editing harness lives elsewhere; landing only needs a no-op so the
// embedded React script can mount without errors when served standalone.

function useTweaks(defaults) {
  const [values] = React.useState(defaults);
  const setTweak = React.useCallback(() => {}, []);
  return [values, setTweak];
}

function TweaksPanel() { return null; }
function TweakSection() { return null; }
function TweakToggle() { return null; }
function TweakSlider() { return null; }
function TweakRadio() { return null; }
function TweakSelect() { return null; }
function TweakText() { return null; }
function TweakNumber() { return null; }
function TweakColor() { return null; }
function TweakButton() { return null; }
function TweakRow() { return null; }

Object.assign(window, {
  useTweaks, TweaksPanel, TweakSection, TweakRow,
  TweakSlider, TweakToggle, TweakRadio, TweakSelect,
  TweakText, TweakNumber, TweakColor, TweakButton,
});
