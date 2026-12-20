function tf = wordle_has_display()
  % WORDLE_HAS_DISPLAY  True when figures can open in windows on a screen.
  if ispc() || ismac()
    tf = true;
  else
    tf = ~isempty(getenv('DISPLAY')) || ~isempty(getenv('WAYLAND_DISPLAY'));
  end
end
