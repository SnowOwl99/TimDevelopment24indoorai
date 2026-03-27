-- Seed: invoices.EntityRoutingConfig
-- Generated from: 20190902 - Invoicing Information - Copy.xlsx
-- Entities with email AND status=Live are IsActive=1; others IsActive=0

-- Clear existing seed data (safe for fresh environments only)
-- DELETE FROM invoices.EntityRoutingConfig;

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Indoor Holding B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('09d2a3a4-8ca8-4843-a0e5-5f0252e8c1cd', N'24 Indoor Holding B.V.', 'invoices.24indoorholding@24indoor.com', 'NL', N'["24 Indoor Holding"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Indoor Capital B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('ec238c91-a827-42a3-83b2-6a09c5e294a6', N'24 Indoor Capital B.V.', 'invoices.24indoorcapital@24indoor.com', 'NL', N'["24 Indoor Capital"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Indoor Support B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('7fc990dc-9ae5-40f2-96fd-40e16bfb1dfb', N'24 Indoor Support B.V.', 'invoices.24indoorsupport@24indoor.com', 'NL', N'["24 Indoor Support"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Indoor Play Holding B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('336368aa-19d6-4da8-a543-54ca066441ba', N'24 Indoor Play Holding B.V.', 'invoices.24indoorplayholding@24indoor.com', 'NL', N'["24 Indoor Play Holding"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Indoor Jump Holding B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('660b4d95-f9c5-4f7c-a440-a36dc3a06fb1', N'24 Indoor Jump Holding B.V.', 'invoices.24indoorjumpholding@24indoor.com', 'NL', N'["24 Indoor Jump Holding"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Indoor EU Holding B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('89d95053-8bb3-435a-a1cd-9aecf23df90c', N'24 Indoor EU Holding B.V.', 'invoices.24indooreuholding@24indoor.com', 'NL', N'["24 Indoor EU Holding"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Intell Prop B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('431be8ba-1eed-4093-9240-c4730845ed13', N'24 Intell Prop B.V.', 'invoices.24intellprop@24indoor.com', 'NL', N'["24 Intell Prop"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'Monkey Town the Netherlands B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('1ed31f34-ca17-473c-b14d-764b049c339f', N'Monkey Town the Netherlands B.V.', 'invoices.monkeytownthenetherlands@24indoor.com', 'NL', N'["Monkey Town the Netherlands"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'Monkey Town Merchandise B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('9f57aec9-fd20-4088-9d3c-0dac8e6a9ce2', N'Monkey Town Merchandise B.V.', 'invoices.monkeytownmerchandise@24indoor.com', 'NL', N'["Monkey Town Merchandise"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'Street Jump Franchise B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('63efc02a-2440-408e-8dfd-f382f8f62a6a', N'Street Jump Franchise B.V.', 'invoices.streetjumpfranchise@24indoor.com', 'NL', N'["Street Jump Franchise"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'Street Jump Merchandise B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('942f2b51-7e5a-4f8a-945e-4beae100d056', N'Street Jump Merchandise B.V.', 'invoices.24streetjumpmerchandise@24indoor.com', 'NL', N'["Street Jump Merchandise"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Jump Diemen B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('95d3d81c-ab00-4edb-b15c-6e7d3cdf5c5e', N'24 Jump Diemen B.V.', 'invoices.24jumpdiemen@24indoor.com', 'NL', N'["24 Jump Diemen"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Jump Heerlen B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('48d71dd5-a262-4340-abeb-81edf6017a75', N'24 Jump Heerlen B.V.', 'invoices.24jumpheerlen@24indoor.com', 'NL', N'["24 Jump Heerlen"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Jump Warmond B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('76d8e13a-3172-47e5-9224-a5781d0444b2', N'24 Jump Warmond B.V.', 'invoices.24jumpwarmond@24indoor.com', 'NL', N'["24 Jump Warmond"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Amersfoort B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('8a3aa6df-9a13-4b7a-aea5-8b71333826d0', N'24 Play Amersfoort B.V.', 'invoices.24playamersfoort@24indoor.com', 'NL', N'["24 Play Amersfoort"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Amsterdam B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('7a234b2f-ae25-46b1-944f-ffe524a7bbbc', N'24 Play Amsterdam B.V.', 'invoices.24playamsterdam@24indoor.com', 'NL', N'["24 Play Amsterdam"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Bleiswijk B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('180014e9-f402-4beb-a612-13bb6897309e', N'24 Play Bleiswijk B.V.', 'invoices.24playbleiswijk@24indoor.com', 'NL', N'["24 Play Bleiswijk"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Breda B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('4a4af259-18f5-4932-9215-2764a6e7c268', N'24 Play Breda B.V.', 'invoices.24playbreda@24indoor.com', 'NL', N'["24 Play Breda"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Bungelland B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('732026cd-839d-4d3f-847b-a90eec74ebe8', N'24 Play Bungelland B.V.', 'invoices.24playbungelland@24indoor.com', 'NL', N'["24 Play Bungelland"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Diemen B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('1c8af6dd-a6c8-49d0-90e5-0e68cd0f71da', N'24 Play Diemen B.V.', 'invoices.24playdiemen@24indoor.com', 'NL', N'["24 Play Diemen"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Eindhoven B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('10daf77a-d790-4738-bd92-d48ed179c3a2', N'24 Play Eindhoven B.V.', 'invoices.24playeindhoven@24indoor.com', 'NL', N'["24 Play Eindhoven"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Gouda B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('7119736b-5c82-4f99-856b-ab41857c88e9', N'24 Play Gouda B.V.', 'invoices.24playgouda@24indoor.com', 'NL', N'["24 Play Gouda"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Heerlen B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('3217b5fd-1feb-4fbf-9216-7689438f0413', N'24 Play Heerlen B.V.', 'invoices.24playheerlen@24indoor.com', 'NL', N'["24 Play Heerlen"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Rijswijk B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('b91bb991-f879-4748-b8b2-adcc1add8312', N'24 Play Rijswijk B.V.', 'invoices.24playrijswijk@24indoor.com', 'NL', N'["24 Play Rijswijk"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Spijkenisse B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('66c20346-309c-4d23-921f-76c40dae5882', N'24 Play Spijkenisse B.V.', 'invoices.24playspijkenisse@24indoor.com', 'NL', N'["24 Play Spijkenisse"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Warmond B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('e953ab9e-a2fa-4c89-b036-54d1fdf8363c', N'24 Play Warmond B.V.', 'invoices.24playwarmond@24indoor.com', 'NL', N'["24 Play Warmond"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Amsterdam III B.V. (Candy Castle)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('dbfbc45b-a8b6-4989-aace-6474d45a58de', N'24 Play Amsterdam III B.V. (Candy Castle)', 'invoices.24playamsterdamIII@24indoor.com', 'NL', N'["24 Play Amsterdam III (Candy Castle)", "24 Play Amsterdam III", "Candy Castle"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'Monkey Town Franchise Holding B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('a95db8dc-5e55-400e-92bd-ae41c56241c3', N'Monkey Town Franchise Holding B.V.', 'invoices.monkeytownfranchiseholding@24indoor.com', 'NL', N'["Monkey Town Franchise Holding"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Jump IP B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('2c05e394-7507-4a74-8b4d-731b270c92a5', N'24 Jump IP B.V.', 'invoices.24jumpip@24indoor.com', 'NL', N'["24 Jump IP"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Amsterdam II B.V. (Kadoelen)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('acd99798-6a39-4c7b-9494-2c2a99316cc0', N'24 Play Amsterdam II B.V. (Kadoelen)', 'invoices.24playamsterdamII@24indoor.com', 'NL', N'["24 Play Amsterdam II (Kadoelen)", "24 Play Amsterdam II", "Kadoelen"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'Monkey Town Franchise EU B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('89e54b59-f744-46e2-9bff-fe66281c84ac', N'Monkey Town Franchise EU B.V.', 'invoices.monkeytownfranchiseEU@24indoor.com', 'NL', N'["Monkey Town Franchise EU"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'Monkey Town Franchise World B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('2c0caeb5-aa4a-4908-9ed8-432677216b64', N'Monkey Town Franchise World B.V.', 'invoices.monkeytownfranchiseWorld@24indoor.com', 'NL', N'["Monkey Town Franchise World"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Vlaardingen B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('987796ef-1f27-485a-9c31-5b0bb1dc8eb3', N'24 Play Vlaardingen B.V.', 'invoices.24playvlaardingen@24indoor.com', 'NL', N'["24 Play Vlaardingen"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Arnhem B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('59c66bee-8e08-4f9e-81d6-df8e75bcf2eb', N'24 Play Arnhem B.V.', 'invoices.24playarnhem@24indoor.com', 'NL', N'["24 Play Arnhem"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Sittard B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('c1985936-548f-42d7-9259-46b6770a4c61', N'24 Play Sittard B.V.', 'invoices.24playsittard@24indoor.com', 'NL', N'["24 Play Sittard"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Den Haag B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('e7928a40-c71a-423d-8c5b-7ccc857d566f', N'24 Play Den Haag B.V.', 'invoices.24playdenhaag@24indoor.com', 'NL', N'["24 Play Den Haag"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Leidschendam B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('27cb9a0e-9a18-40f9-8437-aa73e1c935a5', N'24 Play Leidschendam B.V.', 'invoices.24playleidschendam@24indoor.com', 'NL', N'["24 Play Leidschendam"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Almelo B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('e75c8e9b-a1b9-4f85-997d-2df4b49a2909', N'24 Play Almelo B.V.', 'invoices.24playalmelo@24indoor.com', 'NL', N'["24 Play Almelo"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Wijchen B.V.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('3b4147d5-dec5-4831-8770-d250eefa40dd', N'24 Play Wijchen B.V.', 'invoices.24playwijchen@24indoor.com', 'NL', N'["24 Play Wijchen"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Indoor Germany GmbH')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('ee352360-e721-44f6-a049-929391d2d172', N'24 Indoor Germany GmbH', 'invoices.24indoorgermanyholding@24indoor.com', 'GER', N'["24 Indoor Germany"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Indoor Support Germany GmbH')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('dcadd828-a97a-41ce-a0dc-50eb2678b7b2', N'24 Indoor Support Germany GmbH', 'invoices.24indoorsupportgermany@24indoor.com', 'GER', N'["24 Indoor Support Germany"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 10 GmbH (Karlsruhe)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('1c90c501-87d0-4548-b2ec-8dedfaf07f87', N'24 Play 10 GmbH (Karlsruhe)', 'invoices.24play10@24indoor.com', 'GER', N'["24 Play 10 (Karlsruhe)", "24 Play 10", "Karlsruhe"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 11 GmbH (Dortmund)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('8dc2590d-101e-4684-9929-aef6b7a9b286', N'24 Play 11 GmbH (Dortmund)', 'invoices.24play11@24indoor.com', 'GER', N'["24 Play 11 (Dortmund)", "24 Play 11", "Dortmund"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 12 GmbH (Chemnitz)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('c799d314-32c6-4c36-a8cf-3caa6a635f1b', N'24 Play 12 GmbH (Chemnitz)', 'invoices.24play12@24indoor.com', 'GER', N'["24 Play 12 (Chemnitz)", "24 Play 12", "Chemnitz"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 13 GmbH (Leipzig)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('ae93012f-3176-4a4a-a388-3dbf91bc0d41', N'24 Play 13 GmbH (Leipzig)', 'invoices.24play13@24indoor.com', 'GER', N'["24 Play 13 (Leipzig)", "24 Play 13", "Leipzig"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 14 GmbH (Duisburg)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('0b3a8006-c407-44e9-8d5e-3fac5e51d7ba', N'24 Play 14 GmbH (Duisburg)', 'invoices.24play14@24indoor.com', 'GER', N'["24 Play 14 (Duisburg)", "24 Play 14", "Duisburg"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 15 GmbH (Troisdorf)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('15dc94d1-5ef0-4753-9b3a-41211cd940a9', N'24 Play 15 GmbH (Troisdorf)', 'invoices.24play15@24indoor.com', 'GER', N'["24 Play 15 (Troisdorf)", "24 Play 15", "Troisdorf"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 16 GmbH (Braunschweig)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('ba7ac535-d9bb-4594-8c64-9df7eda243de', N'24 Play 16 GmbH (Braunschweig)', 'invoices.24play16@24indoor.com', 'GER', N'["24 Play 16 (Braunschweig)", "24 Play 16", "Braunschweig"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 17 GmbH (Magdeburg)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('f3f3607b-1aae-4f5b-87b1-60246a7f8cae', N'24 Play 17 GmbH (Magdeburg)', 'invoices.24play17@24indoor.com', 'GER', N'["24 Play 17 (Magdeburg)", "24 Play 17", "Magdeburg"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 18 GmbH (Hannover-Langenhagen)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('c5ef3763-72f5-4647-8f34-9de39d343b06', N'24 Play 18 GmbH (Hannover-Langenhagen)', 'invoices.24play18@24indoor.com', 'GER', N'["24 Play 18 (Hannover-Langenhagen)", "24 Play 18", "Hannover-Langenhagen"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 19 GmbH (Fuerth)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('1a3fc849-55fd-41ec-bdb1-e5ae03fd844f', N'24 Play 19 GmbH (Fuerth)', 'invoices.24play19@24indoor.com', 'GER', N'["24 Play 19 (Fuerth)", "24 Play 19", "Fuerth"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 20 GmbH - Tobebox (Oberhausen)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('88ce2d91-2023-4f6f-8ae9-e377e7a62475', N'24 Play 20 GmbH - Tobebox (Oberhausen)', 'invoices.24play20@24indoor.com', 'GER', N'["24 Play 20 - Tobebox (Oberhausen)", "24 Play 20 - Tobebox", "Oberhausen"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 21 GmbH (Berlin Kaulsdorf)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('c26efb8b-3b06-43c7-874f-beb8bdaa2999', N'24 Play 21 GmbH (Berlin Kaulsdorf)', 'invoices.24play21@24indoor.com', 'GER', N'["24 Play 21 (Berlin Kaulsdorf)", "24 Play 21", "Berlin Kaulsdorf"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 22 GmbH (Bochum-S├╝dwest)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('b6e99deb-eabc-4d06-92e8-917b1a90bf22', N'24 Play 22 GmbH (Bochum-S├╝dwest)', 'invoices.24play22@24indoor.com', 'GER', N'["24 Play 22 (Bochum-S├╝dwest)", "24 Play 22", "Bochum-S├╝dwest"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 23 GmbH (Kassel)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('0ccd618c-7d52-4119-869f-06ea6ead3a72', N'24 Play 23 GmbH (Kassel)', 'invoices.24play23@24indoor.com', 'GER', N'["24 Play 23 (Kassel)", "24 Play 23", "Kassel"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 24 GmbH (Neukirchen-Vluyn)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('dabb1674-1e62-43bb-ab58-a24942ca545a', N'24 Play 24 GmbH (Neukirchen-Vluyn)', 'invoices.24play24@24indoor.com', 'GER', N'["24 Play 24 (Neukirchen-Vluyn)", "24 Play 24", "Neukirchen-Vluyn"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 25 GmbH (Grenzach-Wyhlen')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('84140672-9476-4a45-b237-2073203e26ae', N'24 Play 25 GmbH (Grenzach-Wyhlen', 'invoices.24play25@24indoor.com', 'GER', N'["24 Play 25 (Grenzach-Wyhlen", "24 Play 25"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 26 GmbH (Berlin-Teltow)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('bb73ef04-34f2-4045-852a-9b03342274c5', N'24 Play 26 GmbH (Berlin-Teltow)', 'invoices.24play26@24indoor.com', 'GER', N'["24 Play 26 (Berlin-Teltow)", "24 Play 26", "Berlin-Teltow"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 27 GmbH --> overgedragen')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('0c69c247-5547-4308-b2ba-8f9b93f0cc94', N'24 Play 27 GmbH --> overgedragen', 'invoices.24play27@24indoor.com', 'GER', N'["24 Play 27 --> overgedragen"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 28 GmbH (Leipzig West)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('b8aa75cb-9644-4f78-b74f-afc182d230a3', N'24 Play 28 GmbH (Leipzig West)', 'invoices.24play28@24indoor.com', 'GER', N'["24 Play 28 (Leipzig West)", "24 Play 28", "Leipzig West"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 29 GmbH (Muenster')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('b3498410-bafe-4066-824b-e0715e3f8602', N'24 Play 29 GmbH (Muenster', 'invoices.24play29@24indoor.com', 'GER', N'["24 Play 29 (Muenster", "24 Play 29"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 30 GmbH (Gelsenkirchen)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('ccb594d0-43fb-49fb-9275-cc51a40d82bc', N'24 Play 30 GmbH (Gelsenkirchen)', 'invoices.24play30@24indoor.com', 'GER', N'["24 Play 30 (Gelsenkirchen)", "24 Play 30", "Gelsenkirchen"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 31 GmbH (Essen)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('24810f5a-56ae-4a66-90cb-f9ab9024974f', N'24 Play 31 GmbH (Essen)', 'invoices.24play31@24indoor.com', 'GER', N'["24 Play 31 (Essen)", "24 Play 31", "Essen"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 32 GmbH (Hamburg-Oost)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('f645001f-2ed6-47ca-b503-38f9cf7ec4df', N'24 Play 32 GmbH (Hamburg-Oost)', 'invoices.24play32@24indoor.com', 'GER', N'["24 Play 32 (Hamburg-Oost)", "24 Play 32", "Hamburg-Oost"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 33 GmbH (Frankfurt Nord/West)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('4ced8f1c-7b38-4ab5-a801-8781e4291614', N'24 Play 33 GmbH (Frankfurt Nord/West)', 'invoices.24play33@24indoor.com', 'GER', N'["24 Play 33 (Frankfurt Nord/West)", "24 Play 33", "Frankfurt Nord/West"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 34 GmbH')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('bafb0fb0-461f-4537-a6f9-e251e88ccaae', N'24 Play 34 GmbH', 'invoices.24play34@24indoor.com', 'GER', N'["24 Play 34"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 35 GmbH (Castrop-Rauxel)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('9a732c20-5f4d-4030-88a4-63e3fbb4a97f', N'24 Play 35 GmbH (Castrop-Rauxel)', 'invoices.24play35@24indoor.com', 'GER', N'["24 Play 35 (Castrop-Rauxel)", "24 Play 35", "Castrop-Rauxel"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 36 GmbH (Muenchen-Mitte)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('cd96c975-2c64-441a-bc7a-29e3f4ee53af', N'24 Play 36 GmbH (Muenchen-Mitte)', 'invoices.24play36@24indoor.com', 'GER', N'["24 Play 36 (Muenchen-Mitte)", "24 Play 36", "Muenchen-Mitte"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 37 GmbH (Bielefeld)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('a9fe203c-294e-4d94-9228-62982d6ba475', N'24 Play 37 GmbH (Bielefeld)', 'invoices.24play37@24indoor.com', 'GER', N'["24 Play 37 (Bielefeld)", "24 Play 37", "Bielefeld"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 38 GmbH')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('0782b69f-44df-4da9-a0d1-2340baa588a7', N'24 Play 38 GmbH', 'invoices.24play38@24indoor.com', 'GER', N'["24 Play 38"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 39 GmbH')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('bdad1b6b-951d-4ed4-afb7-d05d5572b5ef', N'24 Play 39 GmbH', 'invoices.24play39@24indoor.com', 'GER', N'["24 Play 39"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play 40 GmbH')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('8c2ba851-806b-4608-a884-95c7f43cf451', N'24 Play 40 GmbH', 'invoices.24play40@24indoor.com', 'GER', N'["24 Play 40"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Indoor Swiss AG (Horgen)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('d6374452-5992-4f54-8c02-ff0baad72194', N'24 Indoor Swiss AG (Horgen)', 'finance.horgen@monkeytown.ch', 'CHE', N'["24 Indoor Swiss (Horgen)", "24 Indoor Swiss", "Horgen"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play GmbH (Ruemlang)')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('9d38ac5b-3cf4-4f04-93d2-7b6f49f410a5', N'24 Play GmbH (Ruemlang)', 'finance.ruemlang@monkeytown.ch', 'CHE', N'["24 Play (Ruemlang)", "24 Play", "Ruemlang"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Indoor Spain S.L.U.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('23951956-98dc-4cdb-aabc-46917058f600', N'24 Indoor Spain S.L.U.', 'invoices.24indoorspain@24indoor.com', 'ES', N'["24 Indoor Spain"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Indoor Support Spain S.L.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('88e92c72-78e0-4943-a780-192121968e4f', N'24 Indoor Support Spain S.L.', 'invoices.24indoorsupportspain@24indoor.com', 'ES', N'["24 Indoor Support Spain"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Iberia Madrid S.L.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('46734c43-3dc9-4b4b-a862-b9235efb5366', N'24 Play Iberia Madrid S.L.', 'invoices.24playiberiamadrid@24indoor.com', 'ES', N'["24 Play Iberia Madrid"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Barcelona S.L.')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('4b5af975-2fed-406c-a8ea-365650276252', N'24 Play Barcelona S.L.', 'invoices.24playbarcelona@24indoor.com', 'ES', N'["24 Play Barcelona"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Indoor UK Ltd')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('bbd3a567-5cb9-46c2-8ced-5e217d7d8bc2', N'24 Indoor UK Ltd', 'invoices.24indooruk@24indoor.com', 'UK', N'["24 Indoor UK"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Indoor Support Ltd')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('f24a542d-1d97-4776-a863-1a618ab6408c', N'24 Indoor Support Ltd', 'invoices.24indoorsupportuk@24indoor.com', 'UK', N'["24 Indoor Support"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'Rascals Party and Play Centre Ltd')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('4c3dbec1-2aca-468b-8870-5e94df01e21f', N'Rascals Party and Play Centre Ltd', 'invoices.rascalspartyandplay@24indoor.com', 'UK', N'["Rascals Party and Play Centre"]', 1);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Manchester Ltd')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('75fed649-fccb-425a-854a-55ad0eda1974', N'24 Play Manchester Ltd', NULL, 'UK', N'["24 Play Manchester"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Kirby Ltd')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('bfbe6f70-42aa-47ad-9ef7-d9520ec9d9dc', N'24 Play Kirby Ltd', NULL, 'UK', N'["24 Play Kirby"]', 0);

IF NOT EXISTS (SELECT 1 FROM invoices.EntityRoutingConfig WHERE EntityName = N'24 Play Romford Ltd')
    INSERT INTO invoices.EntityRoutingConfig (EntityConfigId, EntityName, DestinationEmail, Country, Patterns, IsActive)
    VALUES ('de7b6d11-1758-4e83-b2e9-9096cd6ead81', N'24 Play Romford Ltd', NULL, 'UK', N'["24 Play Romford"]', 0);

PRINT 'EntityRoutingConfig seeded: 84 entities';
