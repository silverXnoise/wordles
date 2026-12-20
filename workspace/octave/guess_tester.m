% GUESS_TESTER  The site's WordleBot-style guess tester, in the console.
%   guess_tester            play a random answer: type guesses, see the bot's view
%   answer = 'knoll'; guess_tester     play a chosen answer
%   answer = ''; guess_tester          analyse a game: type each guess and its colours
% For every guess it shows the bits the colours gave you, the bits the
% guess was worth on average, the answers left and the bot's picks.
if ~exist('W', 'var'), W = wordle_load(); end
if ~exist('M', 'var'), M = wordle_full_matrix(W); end
cost = wordle_cost_params(W);
if ~exist('answer', 'var'), answer = W.answers{randi(W.nA)}; end
analyse = isempty(answer);
remaining = 1:W.nA;
if analyse
  fprintf('\nWordle guess tester. Enter each guess, then its colours (g = green, y = yellow, - = grey). Type q to quit.\n');
else
  fprintf('\nWordle guess tester. Guess the hidden answer. Type q to quit.\n');
end
pat = -1;
for turn = 1:6
  [b, Sb] = wordle_best_guess(M, remaining, 'steps', cost);
  fprintf('\n%d answers possible (%.2f bits of uncertainty). Bot''s pick: %s\n', numel(remaining), log2(numel(remaining)), upper(W.words{b}));
  guess = lower(strtrim(input('Your guess: ', 's')));
  if strcmp(guess, 'q'), break; end
  if ~isKey(W.index, guess), fprintf('  Not in the word list.\n'); continue; end
  gi = W.index(guess);
  if analyse
    pat = wordle_str2pattern(strtrim(input('Colours (e.g. -y--g): ', 's')));
  else
    pat = wordle_score(guess, answer);
  end
  S = wordle_scores(M, gi, remaining, cost);
  after = remaining(M(gi, remaining) == pat);
  fprintf('  %s  %s\n', upper(guess), wordle_pattern_str(pat));
  if isempty(after), fprintf('  No answer fits those colours.\n'); break; end
  fprintf('  The colours told you %.2f bits (the guess was worth %.2f on average); %d answers left.\n', ...
          log2(numel(remaining) / numel(after)), S.entropy, numel(after));
  if ~isempty(Sb)
    fprintf('  Estimated guesses to finish: yours %.2f, the bot''s %.2f.\n', S.steps, min(Sb.steps));
  end
  remaining = after;
  if pat == 242, fprintf('  Solved in %d!\n', turn); break; end
  if numel(remaining) <= 12, fprintf('  Possible: %s\n', strjoin(W.answers(remaining), ', ')); end
end
if ~analyse && pat ~= 242, fprintf('The answer was %s.\n', upper(answer)); end

