function C = wordle_bucket_counts(M, guesses, remaining)
  % WORDLE_BUCKET_COUNTS  How the remaining answers split by colour pattern.
  %   C = wordle_bucket_counts(M, guesses, remaining)
  % guesses: row indexes into M (W.words), or [] for every word.
  % remaining: column indexes (answers still possible).
  % C(k, p+1) is how many remaining answers give pattern p for guess k.
  if isempty(guesses), guesses = 1:size(M, 1); end
  ng = numel(guesses);
  n = numel(remaining);
  C = zeros(ng, 243);
  chunk = max(1, floor(4e6 / max(n, 1)));
  for s = 1:chunk:ng
    k = s:min(ng, s + chunk - 1);
    sub = double(M(guesses(k), remaining));
    r = repmat((1:numel(k))', n, 1);
    C(k, :) = accumarray([r, sub(:) + 1], 1, [numel(k), 243]);
  end
end
