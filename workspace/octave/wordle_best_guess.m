function [g, S] = wordle_best_guess(M, remaining, heuristic, cost, allowed)
  % WORDLE_BEST_GUESS  The guess a greedy bot plays.
  %   g = wordle_best_guess(M, remaining, heuristic, cost)
  %   g = wordle_best_guess(M, remaining, heuristic, cost, allowed)
  % heuristic: 'steps' (fewest estimated guesses, like the site's bot),
  % 'entropy' (most bits), 'information' (3Blue1Brown's second solver) or
  % 'expected' (smallest expected group). Ties go to possible answers.
  % With one or two answers left it just guesses one of them.
  if numel(remaining) <= 2
    g = remaining(1);
    S = [];
    return
  end
  if nargin < 5 || isempty(allowed), allowed = 1:size(M, 1); end
  S = wordle_scores(M, allowed, remaining, cost);
  switch heuristic
    case 'steps',       key = S.steps;
    case 'entropy',     key = -S.entropy;
    case 'information', key = S.info;
    case 'expected',    key = S.expected;
    otherwise, error('unknown heuristic %s', heuristic);
  end
  is_cand = ismember(allowed(:), remaining(:));
  key = key - 1e-9 * is_cand;
  [~, k] = min(key);
  g = allowed(k);
end
