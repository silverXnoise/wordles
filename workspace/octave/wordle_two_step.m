function [h1, h2] = wordle_two_step(M, first, remaining)
  % WORDLE_TWO_STEP  Bits from a first guess and from the best second guess.
  %   [h1, h2] = wordle_two_step(M, W.index('salet'), 1:W.nA)
  % After the first guess, each colour pattern leaves a group of answers; the
  % second guess is the one with the most bits for that group. h2 averages
  % those bits over the groups. 3Blue1Brown ranked openers by h1 + h2.
  n = numel(remaining);
  row = double(M(first, remaining));
  counts = accumarray(row(:) + 1, 1, [243 1]);
  h1 = wordle_entropy(counts');
  h2 = 0;
  for p = find(counts)' - 1
    grp = remaining(row == p);
    if p == 242 || numel(grp) < 2, continue; end
    if numel(grp) == 2
      best = 1;
    else
      best = max(wordle_entropy(wordle_bucket_counts(M, [], grp)));
    end
    h2 = h2 + numel(grp) / n * best;
  end
end
