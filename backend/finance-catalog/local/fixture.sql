INSERT INTO finance_catalog_revision VALUES('synthetic',1);
INSERT INTO finance_category_groups_v2(account_id,id,name,sort_order) VALUES('synthetic','transport','Auto e trasporti',1),('synthetic','home','Casa',2);
INSERT INTO finance_categories_v2(account_id,id,group_id,name,normalized_name,kind,sort_order) VALUES('synthetic','fuel','transport','Benzina','benzina','expense',1),('synthetic','service','transport','Manutenzione','manutenzione','expense',2),('synthetic','objects','home','Oggetti','oggetti','expense',1);
INSERT INTO finance_category_aliases_v2 VALUES('synthetic','fuel','Benzina','historical');
INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) VALUES(1,'Benzina',-35,'2026-10-15','Trade Republic','Eseguito','Spesa');
INSERT INTO finance_movement_category_v2 VALUES('synthetic',1,'fuel','Benzina','manual',1);
