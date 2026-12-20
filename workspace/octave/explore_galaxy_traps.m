% EXPLORE_GALAXY_TRAPS  Chapters 6, 9 and 11: the word galaxy, one-letter
% traps and every answer so far.
if ~exist('W', 'var'), W = wordle_load(); end
C = double(W.codes);
n = W.nW;

% ---- Chapter 6: the galaxy (principal components of letter-by-position one-hot)
X = zeros(n, 156);
for i = 1:5
  X(sub2ind(size(X), (1:n)', (i - 1) * 26 + C(:, i))) = 1;
  X(sub2ind(size(X), (1:n)', 130 + C(:, i))) = 0.6;
end
X = bsxfun(@minus, X, mean(X));
[~, ~, V] = svd(X, 'econ');
P = X * V(:, 1:3);
h = wordle_figure('galaxy');
scatter3(P(W.nA+1:end, 1), P(W.nA+1:end, 2), P(W.nA+1:end, 3), 2, [0.6 0.6 0.7]); hold on;
scatter3(P(1:W.nA, 1), P(1:W.nA, 2), P(1:W.nA, 3), 3, [0.33 0.7 0.33]);
title('Chapter 6: the word galaxy (green = answers)'); view(35, 25);
wordle_save(h, 'ch6_galaxy');

% ---- Chapter 9: families of answers that differ in one letter
keys = {};
for k = 1:W.nA
  w = W.answers{k};
  for i = 1:5
    m = w; m(i) = '_';
    keys{end+1} = m; %#ok<SAGROW>
  end
end
[u, ~, id] = unique(keys);
cnt = accumarray(id(:), 1);
[c, o] = sort(cnt, 'descend');
fprintf('\nChapter 9. Biggest one-letter traps among the answers:\n');
for k = 1:8
  members = W.answers(cellfun(@(w) all(w(u{o(k)} ~= '_') == u{o(k)}(u{o(k)} ~= '_')), W.answers));
  fprintf('  %s (%d): %s\n', upper(u{o(k)}), c(k), strjoin(members, ', '));
end

% ---- Chapter 11: every answer so far as a calendar
s = numel(W.history);
d0 = datenum(2021, 6, 19);
days = d0 + (0:s-1);
fprintf('\nChapter 11. %d puzzles played, from %s (%s) to %s (%s), using %d different words.\n', ...
        s, datestr(days(1), 'yyyy-mm-dd'), W.history{1}, datestr(days(end), 'yyyy-mm-dd'), W.history{end}, numel(unique(W.history)));
