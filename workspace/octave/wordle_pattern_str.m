function s = wordle_pattern_str(p)
  % WORDLE_PATTERN_STR  Pattern number to text: G = green, Y = yellow, - = grey.
  %   wordle_pattern_str(242) -> 'GGGGG'
  sym = '-YG';
  s = blanks(5);
  for i = 1:5
    s(i) = sym(mod(p, 3) + 1);
    p = floor(p / 3);
  end
end
