function wordle_save(h, name)
  % WORDLE_SAVE  Save a figure to workspace/octave/figures/<name>.png.
  d = fullfile(fileparts(mfilename('fullpath')), 'figures');
  if ~exist(d, 'dir'), mkdir(d); end
  f = fullfile(d, [name '.png']);
  print(h, f, '-dpng', '-r110');
  fprintf('  saved figures/%s.png\n', name);
  if ~wordle_has_display() && ~wordle_in_jupyter(), close(h); end
end
