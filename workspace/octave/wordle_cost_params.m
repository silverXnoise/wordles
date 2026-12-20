function cost = wordle_cost_params(W)
  % WORDLE_COST_PARAMS  The cost curve h(n) the website uses, as [a b].
  % Read from site/public/data/openers.json (written by analysis/analyze.py),
  % so Octave scores guesses exactly like the site's bot.
  f = fullfile(W.root, 'site', 'public', 'data', 'openers.json');
  cost = [0.6603, -0.0599];
  if exist(f, 'file')
    txt = fileread(f);
    a = regexp(txt, '"costA":\s*(-?[\d.eE+-]+)', 'tokens', 'once');
    b = regexp(txt, '"costB":\s*(-?[\d.eE+-]+)', 'tokens', 'once');
    if ~isempty(a) && ~isempty(b)
      cost = [str2double(a{1}), str2double(b{1})];
    end
  end
end
