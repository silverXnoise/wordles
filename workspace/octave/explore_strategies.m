% EXPLORE_STRATEGIES  Chapter 10: the bot plays every answer with each strategy.
%   explore_strategies                      SALET with all four strategies
%   openers = {'crane','adieu'}; explore_strategies
% Each run takes about a minute in Octave.
if ~exist('W', 'var'), W = wordle_load(); end
if ~exist('M', 'var'), M = wordle_full_matrix(W); end
if ~exist('openers', 'var'), openers = {'salet'}; end
if ~exist('heuristics', 'var'), heuristics = {'steps', 'entropy', 'information', 'expected'}; end
cost = wordle_cost_params(W);
fprintf('\nChapter 10. Average guesses over all %d answers:\n', W.nA);
results = {};
for o = 1:numel(openers)
  for k = 1:numel(heuristics)
    t = tic;
    g = wordle_play_all(M, W.nA, W.index(openers{o}), heuristics{k}, cost);
    fprintf('  %-6s %-12s mean %.3f  worst %d  over six %d  (%.0f s)\n', upper(openers{o}), heuristics{k}, mean(g), max(g), sum(g > 6), toc(t));
    results(end+1, :) = {openers{o}, heuristics{k}, g}; %#ok<SAGROW>
  end
end
g = results{1, 3};
h = wordle_figure('difficulty');
bar(accumarray(min(g, 7), 1, [7 1])); set(gca, 'xticklabel', {'1','2','3','4','5','6','7+'});
xlabel('guesses'); ylabel('answers'); title(sprintf('Chapter 10: guesses needed (%s, %s)', upper(results{1,1}), results{1,2}));
wordle_save(h, 'ch10_difficulty');
[~, o] = sort(g, 'descend');
fprintf('  Hardest answers for %s/%s: %s\n', upper(results{1,1}), results{1,2}, strjoin(arrayfun(@(i) sprintf('%s (%d)', W.answers{i}, g(i)), o(1:10)', 'UniformOutput', false), ', '));
