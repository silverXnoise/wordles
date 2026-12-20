function [guesses, info] = wordle_play_all(M, nA, opener, heuristic, cost)
  % WORDLE_PLAY_ALL  Let the greedy bot play every answer.
  %   guesses = wordle_play_all(M, W.nA, W.index('salet'), 'steps', cost)
  % Returns the number of guesses for each answer, and in info the bits
  % learned per turn (expected = actual on average) and first-guess luck.
  guesses = zeros(nA, 1);
  bits_turn = zeros(12, 1);
  games_turn = zeros(12, 1);
  luck = zeros(nA, 1);
  play(1:nA, opener, 1);
  info.bitsPerTurn = bits_turn ./ max(games_turn, 1);
  info.gamesPerTurn = games_turn;
  info.luckFirst = luck;

  function play(remaining, g, depth)
    n = numel(remaining);
    row = double(M(g, remaining));
    counts = accumarray(row(:) + 1, 1, [243 1]);
    H = wordle_entropy(counts');
    bits_turn(depth) = bits_turn(depth) + H * n;
    games_turn(depth) = games_turn(depth) + n;
    for p = find(counts)' - 1
      grp = remaining(row == p);
      if depth == 1
        luck(grp) = log2(n / numel(grp)) - H;
      end
      if p == 242
        guesses(grp) = depth;
      elseif depth >= 10
        guesses(grp) = depth + 1;
      else
        play(grp, wordle_best_guess(M, grp, heuristic, cost), depth + 1);
      end
    end
  end
end
