-- R-5: finds the stored runs of a board whose score is close to a submitted one (src/lb.js nearCopy: a copied starshade log with a few milliseconds changed).
CREATE INDEX scores_board_score ON scores (board, score);
