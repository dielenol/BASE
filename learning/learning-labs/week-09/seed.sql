INSERT INTO workshop_users (id, name) VALUES ('local-learner', '연습 학습자') ON CONFLICT DO NOTHING;
INSERT INTO workshop_lessons (id, title) VALUES ('http', 'HTTP 요청'), ('html', '의미 있는 HTML') ON CONFLICT DO NOTHING;
