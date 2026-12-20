% EXPLORE_LETTERS  Chapters 1-5 of the site: the alphabet, where letters live,
% the anatomy of a word, the hidden rules and letters that travel together.
%   Run from this folder:  explore_letters
if ~exist('W', 'var'), W = wordle_load(); end
A = cell2mat(W.answers') - 'a' + 1;
G = cell2mat(W.guesses') - 'a' + 1;
abc = 'abcdefghijklmnopqrstuvwxyz';
vowels = ismember(abc, 'aeiou');

% ---- Chapter 1: share of words containing each letter
contains = @(C) arrayfun(@(L) mean(any(C == L, 2)), 1:26);
ca = contains(A); cg = contains(G);
[~, o] = sort(ca, 'descend');
fprintf('\nChapter 1. Letters in the most answers: %s\n', upper(abc(o(1:8))));
fprintf('  S is in %.0f%% of other accepted words but only %.0f%% of answers.\n', 100 * cg(19), 100 * ca(19));
h = wordle_figure('alphabet');
bar([ca(o); cg(o)]');
set(gca, 'xtick', 1:26, 'xticklabel', num2cell(upper(abc(o))));
legend('answers', 'other accepted words'); ylabel('share of words containing the letter');
title('Chapter 1: the alphabet of answers');
wordle_save(h, 'ch1_alphabet');

% ---- Chapter 2: letter by position heatmap (answers)
P = zeros(26, 5);
for i = 1:5, P(:, i) = accumarray(A(:, i), 1, [26 1]); end
h = wordle_figure('positions');
imagesc(P); colorbar; colormap(hot);
set(gca, 'ytick', 1:26, 'yticklabel', num2cell(upper(abc)), 'xtick', 1:5);
xlabel('position'); title('Chapter 2: where letters live (answers)');
wordle_save(h, 'ch2_positions');
[~, top] = max(P);
fprintf('Chapter 2. Most common letter in each position: %s\n', upper(abc(top)));

% ---- Chapter 3: vowels and repeated letters
nv = sum(ismember(A, find(vowels)), 2);
uniq = arrayfun(@(k) numel(unique(A(k, :))), (1:size(A, 1))');
fprintf('Chapter 3. Answers by vowel count (0..5): %s\n', mat2str(accumarray(nv + 1, 1, [6 1])'));
fprintf('  %d answers (%.0f%%) use five different letters.\n', sum(uniq == 5), 100 * mean(uniq == 5));
h = wordle_figure('anatomy');
subplot(1, 2, 1); bar(0:5, accumarray(nv + 1, 1, [6 1])); xlabel('vowels (A E I O U)'); title('Vowels per answer');
subplot(1, 2, 2); bar(1:5, accumarray(uniq, 1, [5 1])); xlabel('different letters'); title('Unique letters');
wordle_save(h, 'ch3_anatomy');

% ---- Chapter 4: the hidden rules (plurals and past tenses)
ends_s = @(w) w(end) == 's' && w(end-1) ~= 's';
ends_ed = @(w) strcmp(w(end-1:end), 'ed');
fa = mean(cellfun(ends_s, W.answers)); fg = mean(cellfun(ends_s, W.guesses));
ea = mean(cellfun(ends_ed, W.answers)); eg = mean(cellfun(ends_ed, W.guesses));
fprintf('Chapter 4. Ends in a single S: %.1f%% of guesses, %.1f%% of answers. Ends in ED: %.1f%% vs %.1f%%.\n', 100*fg, 100*fa, 100*eg, 100*ea);

% ---- Chapter 5: letter pairs (co-occurrence) and bigrams
Co = zeros(26);
for k = 1:size(A, 1)
  u = unique(A(k, :));
  Co(u, u) = Co(u, u) + 1;
end
h = wordle_figure('pairs');
imagesc(Co - diag(diag(Co))); colorbar; axis square;
set(gca, 'xtick', 1:26, 'xticklabel', num2cell(upper(abc)), 'ytick', 1:26, 'yticklabel', num2cell(upper(abc)));
title('Chapter 5: answers containing both letters');
wordle_save(h, 'ch5_pairs');
bg = cellfun(@(w) {w(1:2), w(2:3), w(3:4), w(4:5)}, W.answers, 'UniformOutput', false);
bg = [bg{:}];
[ub, ~, id] = unique(bg);
cnt = accumarray(id(:), 1);
[~, o] = sort(cnt, 'descend');
fprintf('Chapter 5. Most common letter pairs in answers: %s\n', strjoin(upper(ub(o(1:10))), ', '));
