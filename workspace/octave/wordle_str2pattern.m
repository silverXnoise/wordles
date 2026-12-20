function p = wordle_str2pattern(s)
  % WORDLE_STR2PATTERN  Text to pattern number. G/g = green, Y/y = yellow,
  % anything else (-, x, b, .) = grey. wordle_str2pattern('-Y---') -> 3
  s = lower(s);
  d = (s == 'y') + 2 * (s == 'g');
  p = d * [1; 3; 9; 27; 81];
end
