function p = wordle_score(guess, answer)
  % WORDLE_SCORE  Feedback for one guess against one answer, as a number 0..242.
  %   p = wordle_score('crane', 'hurry')
  %
  % Each tile is a base-3 digit with tile 1 least significant:
  % 0 = grey, 1 = yellow, 2 = green. All green is 242. Repeated letters
  % follow the game: greens first, then yellows left to right while unused
  % copies of the letter remain in the answer. Same encoding as the Python
  % analysis and the website.
  res = zeros(1, 5);
  left = answer;
  for i = 1:5
    if guess(i) == answer(i)
      res(i) = 2;
      left(i) = ' ';
    end
  end
  for i = 1:5
    if res(i) == 0
      k = find(left == guess(i), 1);
      if ~isempty(k)
        res(i) = 1;
        left(k) = ' ';
      end
    end
  end
  p = res * [1; 3; 9; 27; 81];
end
