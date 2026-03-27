-- Seed: invoices.EntityRoutingConfig -- Address (visiting), CocNumber, VatNumber
-- Source: "20190902 - Invoicing Information - Copy.xlsx" (Visiting Address columns)
-- Run after: seed-invoices-entity-routing-config.sql and alter-invoices-schema-v7.sql
--
-- Only updates rows that already exist in EntityRoutingConfig.
-- Empty strings leave existing values unchanged (NULLIF guard in the UPDATE).
-- Normalization: VAT without spaces, CoC digits only (NL) or registry format (DE/CH), Address trimmed.
--
-- Notes:
--   - Addresses are VISITING addresses (venue locations), not invoicing/registered addresses.
--   - "24 Indoor Support Ltd" Excel VAT column contains "504103943//UTR5029317323";
--     only the VAT portion (504103943) is stored here. UTR is a separate UK reference.
--   - Holding entities without VAT registration (marked "-" or "N/A" in Excel) are left empty.
--   - Entities without a visiting address in the Excel have empty Address (no update applied).

IF NOT EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = 'invoices' AND TABLE_NAME = 'EntityRoutingConfig' AND COLUMN_NAME = 'VatNumber'
)
BEGIN
    RAISERROR('Run alter-invoices-schema-v7.sql first to add VatNumber, CocNumber, Address.', 16, 1);
    RETURN;
END
GO

;WITH Data (EntityName, Address, CocNumber, VatNumber) AS (
    SELECT * FROM (VALUES
        -- Netherlands -- Holdings / HQ (visiting = Arcadialaan HQ)
        (N'24 Indoor Holding B.V.',                       N'Arcadialaan 18 C/D, 1813 KN Alkmaar',               N'69004838',  N''),
        (N'24 Indoor Capital B.V.',                       N'Arcadialaan 18 C/D, 1813 KN Alkmaar',               N'69008396',  N''),
        (N'24 Indoor Support B.V.',                       N'Arcadialaan 18 C/D, 1813 KN Alkmaar',               N'69011818',  N'NL857691703B01'),
        (N'24 Indoor Play Holding B.V.',                  N'Arcadialaan 18 C/D, 1813 KN Alkmaar',               N'69011834',  N'NL857691727B01'),
        (N'24 Indoor Jump Holding B.V.',                  N'Arcadialaan 18 C/D, 1813 KN Alkmaar',               N'69011826',  N'NL857691715B01'),
        (N'24 Indoor EU Holding B.V.',                    N'Arcadialaan 18 C/D, 1813 KN Alkmaar',               N'70840830',  N'NL857691703B01'),
        (N'24 Intell Prop B.V.',                          N'Arcadialaan 18 C/D, 1813 KN Alkmaar',               N'69008183',  N''),
        (N'Monkey Town the Netherlands B.V.',             N'Arcadialaan 18 C/D, 1813 KN Alkmaar',               N'55484336',  N'NL851733189B01'),
        (N'Monkey Town Merchandise B.V.',                 N'Arcadialaan 18 C/D, 1813 KN Alkmaar',               N'70211655',  N'NL858193784B01'),
        (N'Street Jump Franchise B.V.',                   N'Arcadialaan 18 C/D, 1813 KN Alkmaar',               N'70874034',  N'NL858493457B01'),
        (N'Street Jump Merchandise B.V.',                 N'Arcadialaan 18 C/D, 1813 KN Alkmaar',               N'70874093',  N'NL858493470B01'),

        -- Netherlands -- Venues (visiting = venue location)
        (N'24 Jump Diemen B.V.',                          N'Sniep 26, 1112 AH Diemen',                          N'66959837',  N'NL856770711B01'),
        (N'24 Jump Heerlen B.V.',                         N'Stadionbaan 50, 6416 CS Heerlen',                   N'69263272',  N'NL857808655B01'),
        (N'24 Jump Warmond B.V.',                         N'Veerpolder 12, 2361 KV Warmond',                    N'68073615',  N'NL857290411B01'),
        (N'24 Play Amersfoort B.V.',                      N'Middelhoefseweg 10, 3819 AA Amersfoort',            N'78407141',  N'NL861380137B01'),
        (N'24 Play Amsterdam B.V.',                       N'Zuidermolenweg 32, 1069 CG Amsterdam',              N'68674546',  N'NL857545036B01'),
        (N'24 Play Bleiswijk B.V.',                       N'Kooilaan 1A, 2665 KR Bleiswijk',                    N'63202271',  N'NL855135207B01'),
        (N'24 Play Breda B.V.',                           N'Tramsingel 48 A1, 4814 AC Breda',                   N'72594853',  N'NL859166636B01'),
        (N'24 Play Bungelland B.V.',                      N'Koperstraat 17, 3067 GL Rotterdam',                 N'63416956',  N'NL855226705B01'),
        (N'24 Play Diemen B.V.',                          N'Sniep 26, 1112 AH Diemen',                          N'66364116',  N'NL856514627B01'),
        (N'24 Play Eindhoven B.V.',                       N'Vijfkamplaan 15, 5624 EB Eindhoven',                N'74741462',  N'NL860011112B01'),
        (N'24 Play Gouda B.V.',                           N'Groenhovenpark 1A, 2803 PH Gouda',                  N'64922901',  N'NL855904562B01'),
        (N'24 Play Heerlen B.V.',                         N'Stadionbaan 50, 6416 CS Heerlen',                   N'69262985',  N'NL857808485B01'),
        (N'24 Play Rijswijk B.V.',                        N'Lange Kleiweg 1h, 2288 GH Rijswijk',               N'63223457',  N'NL855144282B01'),
        (N'24 Play Spijkenisse B.V.',                     N'Einsteinweg 6, 3208 KK Spijkenisse',               N'56717547',  N'NL852283489B01'),
        (N'24 Play Warmond B.V.',                         N'Veerpolder 15C, 2361 KX Warmond',                   N'61476153',  N'NL854358031B01'),
        (N'24 Play Amsterdam III B.V. (Candy Castle)',    N'Erik de Roodestraat 14, 1056 AM Amsterdam',         N'63853558',  N'NL855428181B01'),
        (N'Monkey Town Franchise Holding B.V.',           N'',                                                   N'70187274',  N''),
        (N'24 Jump IP B.V.',                              N'',                                                   N'70840733',  N''),
        (N'24 Play Amsterdam II B.V. (Kadoelen)',         N'Sportpark Kadoelen 4, 1035 NB Amsterdam',           N'91015839',  N'NL865527623B01'),
        (N'Monkey Town Franchise EU B.V.',                N'',                                                   N'70207194',  N''),
        (N'Monkey Town Franchise World B.V.',             N'',                                                   N'70211426',  N''),
        (N'24 Play Vlaardingen B.V.',                     N'Zwanensingel 9, 3136 GZ Vlaardingen',              N'66509459',  N'NL856586699B01'),
        (N'24 Play Arnhem B.V.',                          N'Cruquiusweg 3A, 6827 BL Arnhem',                    N'87688409',  N'NL864369980B01'),
        (N'24 Play Sittard B.V.',                         N'Rijksweg Zuid 204, 6134 AG Sittard',               N'94338833',  N'NL866740284B01'),
        (N'24 Play Den Haag B.V.',                        N'Jaap Edenweg 10, 2544 NL Den Haag',                N'94339104',  N'NL866740429B01'),
        (N'24 Play Leidschendam B.V.',                    N'Eglantier 1F, 2262 AP Leidschendam',               N'94339007',  N'NL866740351B01'),
        (N'24 Play Almelo B.V.',                          N'Woonboulevard 40, 7606 JA Almelo',                 N'90594487',  N'NL865374594B01'),
        (N'24 Play Wijchen B.V.',                         N'Nieuweweg 201, 6603 BM Wijchen',                   N'90592948',  N'NL865374442B01'),

        -- Germany -- Venues (visiting = venue location)
        (N'24 Indoor Germany GmbH',                       N'An der Apostelkirche 4, 48143 Muenster',            N'HRB18789',  N''),
        (N'24 Indoor Support Germany GmbH',               N'Keilstrasse 11, 44879 Bochum',                      N'HRB20681',  N'DE357427123'),
        (N'24 Play 10 GmbH (Karlsruhe)',                  N'Daimlerstrasse 7, 76185 Karlsruhe',                 N'HRB18748',  N'DE320855825'),
        (N'24 Play 11 GmbH (Dortmund)',                   N'Schlaegelstrasse 58, 44145 Dortmund',               N'HRB100729', N'DE332477606'),
        (N'24 Play 12 GmbH (Chemnitz)',                   N'Wladimir Sagorski Strasse 22, 09122 Chemnitz',      N'HRB18759',  N'DE332477614'),
        (N'24 Play 13 GmbH (Leipzig)',                    N'Sepp-Verscht-Strasse 1, 04463 Grosspoesna',         N'HRB18776',  N'DE332477622'),
        (N'24 Play 14 GmbH (Duisburg)',                   N'Max-Peters-strasse 21, 47059 Duisburg',             N'HRB18774',  N'DE332477639'),
        (N'24 Play 15 GmbH (Troisdorf)',                  N'Heinkelstrasse 3, 53844 Troisdorf',                 N'HRB20805',  N'DE359890334'),
        (N'24 Play 16 GmbH (Braunschweig)',               N'Pippelweg 62A, 38120 Braunschweig',                N'HRB20810',  N'DE359890342'),
        (N'24 Play 17 GmbH (Magdeburg)',                  N'Salzmannstrasse 23, 39112 Magdeburg',               N'HRB20806',  N'DE359890359'),
        (N'24 Play 18 GmbH (Hannover-Langenhagen)',       N'Kopernikusstrasse 20-22, 30853 Langenhagen',        N'HRB20813',  N'DE359890367'),
        (N'24 Play 19 GmbH (Fuerth)',                     N'Leyher Strasse 80, 90763 Fuerth',                   N'HRB21285',  N'DE288636768'),
        (N'24 Play 20 GmbH - Tobebox (Oberhausen)',       N'Weierstrasse 96, 46149 Oberhausen',                N'HRB25663',  N'DE290277113'),
        (N'24 Play 21 GmbH (Berlin Kaulsdorf)',           N'Am Niederfeld 9, 12621 Berlin',                     N'HRB21893',  N'DE368964336'),
        (N'24 Play 22 GmbH (Bochum-Südwest)',            N'Deimkestrasse 7, 44879 Bochum',                     N'HRB21953',  N'DE369187587'),
        (N'24 Play 23 GmbH (Kassel)',                     N'Lilienthalstrasse 5, 34123 Kassel',                 N'HRB21931',  N'DE368964385'),
        (N'24 Play 24 GmbH (Neukirchen-Vluyn)',           N'Pascalstrasse 5, 47506 Neukirchen-Vluyn',          N'HRB21891',  N'DE368964344'),
        (N'24 Play 25 GmbH (Grenzach-Wyhlen',            N'Rheinallee 35, 79639 Grenzach-Wyhlen',             N'HRB21823',  N'DE368725654'),
        (N'24 Play 26 GmbH (Berlin-Teltow)',              N'Potsdamer Strasse 10, 14513 Teltow',               N'HRB21951',  N'DE369187595'),
        (N'24 Play 27 GmbH --> overgedragen',             N'',                                                   N'HRB21824',  N'DE368725662'),
        (N'24 Play 28 GmbH (Leipzig West)',               N'',                                                   N'HRB21952',  N'DE369187600'),
        (N'24 Play 29 GmbH (Muenster',                   N'Gildenstrasse 26, 48157 Muenster',                  N'HRB11764',  N'DE262607745'),
        (N'24 Play 30 GmbH (Gelsenkirchen)',              N'Kurt-Schumacher-Strasse 157-161, 45881 Gelsenkirchen', N'HRB3832', N'DE223958236'),
        (N'24 Play 31 GmbH (Essen)',                      N'Noeggerathstr. 145, 45143 Essen',                   N'HRB22934',  N'DE457490756'),
        (N'24 Play 32 GmbH (Hamburg-Oost)',               N'',                                                   N'HRB22937',  N'DE457490334'),
        (N'24 Play 33 GmbH (Frankfurt Nord/West)',        N'Limescorso 8, 60439 Frankfurt',                    N'HRB22933',  N'DE457490220'),
        (N'24 Play 34 GmbH',                             N'',                                                   N'HRB22929',  N'DE457490279'),
        (N'24 Play 35 GmbH (Castrop-Rauxel)',             N'',                                                   N'HRB22928',  N'DE457490463'),
        (N'24 Play 36 GmbH (Muenchen-Mitte)',             N'Hansastrasse 5, 80685 Muenchen',                    N'HRB22917',  N''),
        (N'24 Play 37 GmbH (Bielefeld)',                  N'Wilhelm-Bertelsmann-Strasse 25, 33607 Bielefeld',  N'HRB22916',  N'DE457490300'),
        (N'24 Play 38 GmbH',                             N'',                                                   N'HRB22924',  N'DE457489991'),
        (N'24 Play 39 GmbH',                             N'',                                                   N'HRB22922',  N'DE457489967'),
        (N'24 Play 40 GmbH',                             N'',                                                   N'HRB22767',  N'DE457489707'),

        -- Switzerland
        (N'24 Indoor Swiss AG (Horgen)',                  N'Seestrasse 87, 8810 Horgen',                        N'CH-3103002933-9', N'CHE482990599'),
        (N'24 Play GmbH (Ruemlang)',                     N'Oberglatterstrasse 35, 8153 Ruemlang',              N'CH-3104003506-4', N'CHE425043424'),

        -- Spain
        (N'24 Indoor Spain S.L.U.',                      N'Av. Diagonal 463, 08036 Barcelona',                 N'24174413',  N'B21630397'),
        (N'24 Indoor Support Spain S.L.',                N'Av. Diagonal 463, 08036 Barcelona',                 N'24174441',  N'B21825260'),
        (N'24 Play Iberia Madrid S.L.',                  N'Av. Premios Nobel 5, 28850 Torrejon de Ardoz',      N'24176193',  N'ESB21829585'),
        (N'24 Play Barcelona S.L.',                      N'',                                                   N'24174425',  N'ESB21829577'),

        -- United Kingdom
        (N'24 Indoor UK Ltd',                            N'Unit 6 2nd Flr Mulgrave Chambers 26-28 Mulgrave Road, SM2 6LE Sutton, Surrey', N'16287570', N'505175315'),
        (N'24 Indoor Support Ltd',                       N'Unit 6 2nd Flr Mulgrave Chambers 26-28 Mulgrave Road, SM2 6LE Sutton, Surrey', N'16290781', N'504103943'),
        (N'Rascals Party and Play Centre Ltd',           N'Unit 4 Capitol Trade Park Winery Lane Walton Le Dale, PR5 4AR Preston', N'06436346', N'GB924476410'),
        (N'24 Play Manchester Ltd',                      N'',                                                   N'16905867',  N''),
        (N'24 Play Kirby Ltd',                           N'',                                                   N'16945730',  N''),
        (N'24 Play Romford Ltd',                         N'',                                                   N'',          N'')
    ) AS T(EntityName, Address, CocNumber, VatNumber)
)
UPDATE erc
SET
    Address    = CASE WHEN NULLIF(LTRIM(RTRIM(d.Address)), N'') IS NOT NULL THEN LTRIM(RTRIM(d.Address)) ELSE erc.Address END,
    CocNumber  = CASE WHEN NULLIF(LTRIM(RTRIM(d.CocNumber)), N'') IS NOT NULL THEN LTRIM(RTRIM(d.CocNumber)) ELSE erc.CocNumber END,
    VatNumber  = CASE WHEN NULLIF(LTRIM(RTRIM(d.VatNumber)), N'') IS NOT NULL THEN LTRIM(RTRIM(d.VatNumber)) ELSE erc.VatNumber END,
    UpdatedAt  = SYSUTCDATETIME()
FROM invoices.EntityRoutingConfig erc
INNER JOIN Data d ON erc.EntityName = d.EntityName;

PRINT 'EntityRoutingConfig VAT/CoC/Address seed applied (84 entities, visiting addresses from Excel).';
