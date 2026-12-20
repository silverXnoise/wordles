% EXPLORE_OPENERS  Chapter 7: score every accepted word as a first guess.
%   explore_openers              uses SALET for the detail view
%   word = 'crane'; explore_openers
if ~exist('W', 'var'), W = wordle_load(); end
if ~exist('M', 'var'), M = wordle_full_matrix(W); end
if ~exist('word', 'var'), word = 'salet'; end
cost = wordle_cost_params(W);
S = wordle_scores(M, [], 1:W.nA, cost);

[~, by_steps] = sort(S.steps);
[~, by_bits] = sort(S.entropy, 'descend');
fprintf('\nChapter 7. Best openers by estimated guesses (steps) and by information:\n');
fprintf('  %-6s %7s %6s %8s    %-6s %6s\n', 'steps', '', 'bits', 'avg left', 'bits', '');
for k = 1:10
  i = by_steps(k); j = by_bits(k);
  fprintf('  %-6s %7.4f %6.3f %8.1f    %-6s %6.3f\n', upper(W.words{i}), S.steps(i), S.entropy(i), S.expected(i), upper(W.words{j}), S.entropy(j));
end

h = wordle_figure('openers');
is_ans = (1:W.nW)' <= W.nA;
semilogy(S.entropy(~is_ans), S.expected(~is_ans), '.', 'color', [0.55 0.55 0.6], 'markersize', 3); hold on;
semilogy(S.entropy(is_ans), S.expected(is_ans), '.', 'color', [0.2 0.65 0.25], 'markersize', 3); xlabel('bits of information'); ylabel('answers left on average');
title('Chapter 7: every accepted word as an opener'); legend('accepted guesses', 'possible answers');
wordle_save(h, 'ch7_openers');

i = W.index(word);
row = double(M(i, 1:W.nA));
counts = accumarray(row(:) + 1, 1, [243 1]);
[c, o] = sort(counts, 'descend');
c = c(c > 0); o = o(1:numel(c)) - 1;
fprintf('\n%s: rank %d by steps, %.3f bits, %d of 243 colour patterns. Biggest groups:\n', upper(word), find(by_steps == i), S.entropy(i), numel(c));
for k = 1:5
  fprintf('  %s  %4d answers\n', wordle_pattern_str(o(k)), c(k));
end
h = wordle_figure('patterns');
bar(c); xlabel('colour patterns, biggest group first'); ylabel('answers');
title(sprintf('Every colour pattern %s can produce', upper(word)));
wordle_save(h, ['ch7_patterns_' word]);
