function H = wordle_entropy(C)
  % WORDLE_ENTROPY  Shannon entropy in bits of each row of counts.
  %   H = wordle_entropy(C)   H(k) = -sum p log2 p, p = C(k,:) / sum(C(k,:))
  % For a guess this is its expected information: the paper's H(x).
  n = sum(C, 2);
  P = bsxfun(@rdivide, C, max(n, 1));
  L = log2(P);
  L(P == 0) = 0;
  H = -sum(P .* L, 2);
end
