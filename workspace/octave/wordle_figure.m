function h = wordle_figure(name)
  % WORDLE_FIGURE  Open a figure for the preset scripts.
  % In the Octave or MATLAB GUI it opens a window. In Jupyter (Octave kernel)
  % the kernel shows it inline. With no screen at all (Docker, a server) it
  % is drawn off screen with gnuplot. Pair with wordle_save(h, name), which
  % also writes figures/<name>.png.
  persistent ready
  if isempty(ready)
    ready = true;
    if exist('OCTAVE_VERSION', 'builtin') && ~wordle_in_jupyter() && ~wordle_has_display()
      if isempty(available_graphics_toolkits())
        error('No Octave graphics toolkit. Install gnuplot (headless) or run the Octave GUI.');
      end
      warning('off', 'Octave:gnuplot-graphics');
      graphics_toolkit('gnuplot');
    end
  end
  if wordle_in_jupyter()
    h = figure('name', name, 'numbertitle', 'off');  % the kernel shows it inline
  elseif wordle_has_display()
    h = figure('name', name, 'numbertitle', 'off');
  else
    h = figure('visible', 'off', 'name', name, 'numbertitle', 'off');
  end
end
