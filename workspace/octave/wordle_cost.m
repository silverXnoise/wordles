function h = wordle_cost(n, a, b)
  % WORDLE_COST  h(n): estimated guesses to solve a group of n equally likely answers.
  %   h = wordle_cost(n, a, b)
  % h(1) = 1, h(2) = 1.5, otherwise 1 + a ln n + b ln^2 n, never below 1.5,
  % with n allowed to be fractional (n = 2^bits). a and b are fitted by the
  % Python analysis (costA, costB in site/public/data/openers.json).
  n = max(n, 1);
  l = log(n);
  if b < 0, l = min(l, -a / (2 * b)); end  % flat after the curve's peak
  h = max(1.5, 1 + a * l + b * l .^ 2);
  small = n < 2;
  h(small) = 1 + 0.5 * (n(small) - 1);
end
