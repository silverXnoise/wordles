function M = wordle_pattern_matrix(G, A)
  % WORDLE_PATTERN_MATRIX  Feedback for every guess against every answer.
  %   M = wordle_pattern_matrix(G, A)
  % G and A are letter-code matrices (rows of 5 codes, 1..26), for example
  % W.codes and W.codes(1:W.nA, :). M(i, j) is the pattern (0..242, uint8)
  % that guess i gives against answer j. Vectorised over the answers.
  ng = size(G, 1);
  n = size(A, 1);
  M = zeros(ng, n, 'uint8');
  w = [1; 3; 9; 27; 81];
  for gi = 1:ng
    g = G(gi, :);
    green = bsxfun(@eq, A, g);
    res = 2 * double(green);
    for i = 1:5
      L = g(i);
      avail = sum((A == L) & ~green, 2);
      used = zeros(n, 1);
      for j = 1:i-1
        if g(j) == L
          used = used + (res(:, j) == 1);
        end
      end
      y = ~green(:, i) & (avail - used > 0);
      res(y, i) = 1;
    end
    M(gi, :) = uint8(res * w)';
  end
end
