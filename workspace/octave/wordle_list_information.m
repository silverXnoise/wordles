function I = wordle_list_information(words)
  % WORDLE_LIST_INFORMATION  Shannon-style figures for a word list (cell array).
  %   I = wordle_list_information(W.answers)
  % Fields: bits = log2(n); maxBits = 5 log2 26; redundancy = 1 - bits/maxBits;
  % positional(i) = entropy of the letter in position i; chain(i) = entropy of
  % letter i given letters 1..i-1 (these add up to bits); mutual(i,j) =
  % information shared by positions i and j.
  C = cell2mat(words(:)) - 'a' + 1;
  n = size(C, 1);
  I.bits = log2(n);
  I.maxBits = 5 * log2(26);
  I.redundancy = 1 - I.bits / I.maxBits;
  I.positional = zeros(1, 5);
  for i = 1:5
    I.positional(i) = wordle_entropy(accumarray(C(:, i), 1, [26 1])');
  end
  I.chain = zeros(1, 5);
  prev = 0;
  for k = 1:5
    [~, ~, id] = unique(C(:, 1:k), 'rows');
    hk = wordle_entropy(accumarray(id, 1)');
    I.chain(k) = hk - prev;
    prev = hk;
  end
  I.mutual = diag(I.positional);
  for i = 1:5
    for j = i+1:5
      hij = wordle_entropy(accumarray((C(:, i) - 1) * 26 + C(:, j), 1, [676 1])');
      I.mutual(i, j) = I.positional(i) + I.positional(j) - hij;
      I.mutual(j, i) = I.mutual(i, j);
    end
  end
end
