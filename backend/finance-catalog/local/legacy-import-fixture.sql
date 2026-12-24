-- Synthetic legacy schema reconstructed from existing old-contract fixtures.
-- No v2 category or receipt tables and no production data.
CREATE TABLE financial_categories(id INTEGER PRIMARY KEY,name TEXT,sort_order INTEGER);
INSERT INTO financial_categories VALUES(1,'Auto',1),(2,'Casa',2);
CREATE TABLE financial_category_mappings(detail_category TEXT PRIMARY KEY,category_id INTEGER);
INSERT INTO financial_category_mappings VALUES('Benzina',1),('Affitto',2);
CREATE TABLE financial_category_rules(id INTEGER PRIMARY KEY,pattern TEXT,detail_category TEXT,priority INTEGER);
INSERT INTO financial_category_rules VALUES(1,'fuel','Benzina',1);
CREATE TABLE movement_financial_categories(movement_source_row INTEGER PRIMARY KEY,category_id INTEGER,detail_category TEXT,source_category TEXT,source_fingerprint TEXT);
CREATE TABLE os_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE lifeos_stage_identity(id TEXT PRIMARY KEY,kind TEXT NOT NULL);
INSERT INTO lifeos_stage_identity VALUES('lifeos-rework-1224-synthetic','synthetic');
INSERT INTO web_settings VALUES('finance-categories','{"groups":[{"name":"Auto","items":["Benzina"]},{"name":"Casa","items":["Affitto"]}],"income":["Stipendio"]}',4);
INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) VALUES(1,'Benzina',-35,'2026-10-15','Trade Republic','Eseguito','Spesa'),(2,'Stipendio',1500,'2026-10-17','Revolut','Eseguito','Entrata');
INSERT INTO movement_financial_categories SELECT source_row,1,category,category,COALESCE(category,'')||char(31)||COALESCE(description,'')||char(31)||COALESCE(merchant,'')||char(31)||COALESCE(notes,'') FROM movements WHERE source_row=1;
INSERT INTO source_rows VALUES('Budget',3,'["","","","","","","","","","","","","","",500]');
INSERT INTO source_rows VALUES('Riconciliazione stipendi',2,'["2026-10-17","ott 26",1500,1500,0,"Verificato","Revolut"]');
INSERT INTO web_foods(id,name,family,basis,micro,updated_at) VALUES('legacy-magnesium','Synthetic supplement','supplement','g','{"magnesium":3500}','2026-10-15T10:00:00Z');
INSERT INTO web_foods_app VALUES('legacy-magnesium','{"supplementUnit":"capsule"}');
