function S = wordle_scores(M, guesses, remaining, cost)
  % WORDLE_SCORES  Score guesses against the answers still possible.
  %   S = wordle_scores(M, guesses, remaining)          bits, groups, etc.
  %   S = wordle_scores(M, guesses, remaining, [a b])   also steps and 3Blue1Brown's score
  % Fields (one value per guess):
  %   entropy   expected information in bits (higher is better)
  %   expected  expected number of answers left (lower is better)
  %   groups    number of different colour patterns
  %   largest   biggest group left (worst case)
  %   solve     chance the guess is the answer
  %   steps     estimated guesses to finish, counting this one (needs cost)
  %   info      p + (1-p)(1 + h(2^(H0 - H))), 3Blue1Brown's second solver (needs cost)
  if isempty(guesses), guesses = 1:size(M, 1); end
  C = wordle_bucket_counts(M, guesses, remaining);
  n = numel(remaining);
  S.entropy = wordle_entropy(C);
  S.solve = C(:, 243) / n;
  Cg = C;
  Cg(:, 243) = 0;
  S.expected = sum(Cg .^ 2, 2) / n;
  S.groups = sum(C > 0, 2);
  S.largest = max(Cg, [], 2);
  if nargin >= 4 && ~isempty(cost)
    a = cost(1); b = cost(2);
    H = zeros(size(Cg));
    nz = Cg > 0;
    H(nz) = Cg(nz) .* wordle_cost(Cg(nz), a, b);
    S.steps = 1 + sum(H, 2) / n;
    left = max(0, log2(n) - S.entropy);
    S.info = S.solve + (1 - S.solve) .* (1 + wordle_cost(2 .^ left, a, b));
  end
end
