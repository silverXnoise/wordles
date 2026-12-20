% EXPLORE_INFORMATION  Chapter 8 and the entropy paper, step by step.
% Follows Cameron Abbasian, "Using information entropy to 'solve' Wordle",
% and the sources it cites (Shannon 1948; 3Blue1Brown 2022). See docs/entropy.md.
if ~exist('W', 'var'), W = wordle_load(); end
if ~exist('M', 'var'), M = wordle_full_matrix(W); end
cost = wordle_cost_params(W);
nA = W.nA;

fprintf('\n1. Information of one outcome: h(x) = -log2 p(x)\n');
fprintf('   Guessing a card''s suit right (p = 1/4): %.2f bits; wrong (p = 3/4): %.2f bits\n', -log2(1/4), -log2(3/4));
p = wordle_score('crane', 'hurry');
left = sum(M(W.index('crane'), 1:nA) == p);
fprintf('   CRANE against HURRY shows %s: %d of %d answers fit, so %.2f bits (paper: 90 of 2,315, 4.68 bits)\n', ...
        wordle_pattern_str(p), left, nA, log2(nA / left));

fprintf('\n2. Entropy of a guess: H = -sum p log2 p (expected information)\n');
grp = find(M(W.index('crane'), 1:nA) == wordle_str2pattern('-YYY-'));
fprintf('   After CRANE shows a yellow R, A and N, %d answers fit: %s\n', numel(grp), strjoin(W.answers(grp), ', '));
Hs = wordle_entropy(wordle_bucket_counts(M, [], grp));
fprintf('   RAYON is worth %.2f bits = log2(%d): it tells every one of them apart (best possible: %.2f)\n', ...
        Hs(W.index('rayon')), numel(grp), max(Hs));

fprintf('\n3. The best first guess by information is not the best opener\n');
S = wordle_scores(M, [], 1:nA, cost);
[~, ob] = sort(S.entropy, 'descend');
[~, os] = sort(S.steps);
fprintf('   Most bits: %s (%.3f). SALET has %.3f bits (rank %d) but is the best opener under perfect play\n', ...
        upper(W.words{ob(1)}), S.entropy(ob(1)), S.entropy(W.index('salet')), find(ob == W.index('salet')));
fprintf('   (3.421 guesses on the old 2,315-word list, Bertsimas & Paskov). Fewest estimated steps here: %s.\n', upper(W.words{os(1)}));

fprintf('\n4. Looking two guesses ahead (3Blue1Brown)\n');
cands = ob(1:10)';
cands = unique([cands, W.index('salet'), W.index('crane'), W.index('trace')], 'stable');
tot = zeros(numel(cands), 3);
for k = 1:numel(cands)
  [h1, h2] = wordle_two_step(M, cands(k), 1:nA);
  tot(k, :) = [h1, h2, h1 + h2];
end
[~, o] = sort(tot(:, 3), 'descend');
for k = o'
  fprintf('   %-6s %.3f + %.3f = %.3f bits\n', upper(W.words{cands(k)}), tot(k, 1), tot(k, 2), tot(k, 3));
end

fprintf('\n5. Shannon''s redundancy of the word lists\n');
Ia = wordle_list_information(W.answers);
Iall = wordle_list_information(W.words);
fprintf('   An answer carries %.2f bits of a possible %.2f: %.0f%% redundant (all accepted words: %.0f%%)\n', ...
        Ia.bits, Ia.maxBits, 100 * Ia.redundancy, 100 * Iall.redundancy);
fprintf('   Bits per position on its own:      %s\n', sprintf('%.2f ', Ia.positional));
fprintf('   ...given the letters before it:    %s (sum %.2f = log2 %d)\n', sprintf('%.2f ', Ia.chain), sum(Ia.chain), nA);
h = wordle_figure('letter_bits');
bar([Ia.positional; Ia.chain]'); hold on; plot([0.5 5.5], log2(26) * [1 1], 'k--');
xlabel('letter position'); ylabel('bits'); ylim([0 6.5]);
legend('on its own', 'given the letters before it', 'any letter (4.70)', 'location', 'north', 'orientation', 'horizontal');
title('Chapter 8: how much each letter tells you');
wordle_save(h, 'ch8_letter_bits');

fprintf('\n6. Bits per turn when the bot plays every answer from SALET\n');
[g, info] = wordle_play_all(M, nA, W.index('salet'), 'steps', cost);
for t = find(info.gamesPerTurn > 0)'
  fprintf('   guess %d: %.2f bits on average over the %d games still going\n', t, info.bitsPerTurn(t), info.gamesPerTurn(t));
end
fprintf('   First-guess luck: mean %.2f bits, spread %.2f bits. Average guesses %.3f.\n', mean(info.luckFirst), std(info.luckFirst, 1), mean(g));
h = wordle_figure('luck');
hist(info.luckFirst, -6:0.5:6); xlabel('bits more (+) or less (-) than expected'); ylabel('answers');
title('Chapter 8: luck on the first guess (SALET)');
wordle_save(h, 'ch8_luck');
