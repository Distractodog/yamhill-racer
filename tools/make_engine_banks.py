"""Cut engine banks out of real recordings: stretches with their measured revs and throttle -> game/assets/audio/banks/.

Usage: python tools/make_engine_banks.py <folder with the recordings> [race|sports|sport|jet ...] [--out DIR]
Requires FFmpeg (libopus), NumPy and SciPy; run through the heavy gate. Sources, authors, licences: game/assets/audio/CREDITS.md.
<folder> holds each recording under the file name in RECORDINGS, or already decoded as <key>.f32 (mono, 48 kHz, float32).
audio/soundworklet.js plays a bank. <id>.webm: all stretches end to end, each levelled to RMS 0.1 (the F-16 keeps its own
levels). <id>.json: hop (samples between pitch values), f0 / f1 (pitch at idle / redline) and per stretch start, len, load
(1 throttle, .3 idle or light, 0 shut) and f (pitch every hop, in the bank's own unit: engine cycles per second = rpm / 120
unless 'unit' says otherwise; jets: a tone in Hz; helicopter: rotor speed in %).
"""
import json, os, subprocess, sys
from pathlib import Path
import numpy as np
from scipy import signal

SR = 48000
RECORDINGS = {
    'f1sil': 'F1CarsatcornerSilverstoneJuly2012.wav',
    'alonso': 'Alonsos_car_tested_in_garage.ogv',
    'hur2': 'Lamborghini_Huracan_Performante_with_modified_exhaust_-_engine_and_exhaust_sound_(YouTube_2kZ3XTsrgbA).opus',
    'zx6r': 'Lextek_XP13C_Exhaust_Sound-_Kawasaki_ZX-6R_2014.ogg',
    'f110': 'General_Electric_F110-GE-100_-_177th_Fighter_Wing_gas_turbine_engine_testing.ogv',
    'fs_kyA': 'freesound_405086_kyles_preview-hq.mp3',
    'c_leo': 'Polish_Tanks_Maneuvering_in_Poland.ogv',
    'fs_crm2': 'freesound_148855_martian_preview-hq.mp3',
    'c_golf6': 'Volkswagen_Golf_Mk6_with_Fi_Exhaust_-_engine_and_exhaust_sound_(YouTube_n1sqDV2vyZ0).opus',
    'c_x5mf': 'BMW_X5_M_with_Fi_Exhaust_-_engine_and_exhaust_sound_(YouTube_WnnCqzeX_vA).opus',
    'c_x5m': 'BMW_X5_M_-_engine_and_exhaust_sound_(YouTube_sZW0aw9RP8w).opus',
    'c_ae86': 'Zero_car_Toyota_Corolla_1600_GT_2_Door_AE86_Jyväskylän_Talviralli_2023_Kuohu.opus',
    'c_sti2': 'Subaru_WRX_STI_with_Tomei_exhaust_-_engine_and_exhaust_sound_(YouTube_t9X874j-g1E).opus',
    'c_h135': 'Start_&_take-off_of_an_Airbus_Helicopters_H135.webm',
    'fs_b747': 'freesound_346570_hannagreen_preview-hq.mp3',
    'c_luf': 'Lufthansa_Boeing747_beginning_to_taxi.ogv',
    # two parts of one long file (freesound 322321, JLWSound, preview-hq); the seconds in BANKS count from the start of each part
    'fs_c172v': 'freesound_322321_JLWSound_part_v.mp3',
    'fs_c172t': 'freesound_322321_JLWSound_part_t.mp3',
    'bi08': 'G02-08-Biplane Motor Starts and Revs.flac',
    'c_b24': "Mr._Dean_Kamen's_visit_to_Whiteman_AFB_B-Roll.webm",
    'c_sr4': 'The_SR-71.webm',
}
# engine orders (per two turns of the crank) that carry the pitch, with weights
V10 = [(5, 1.5), (10, 2), (15, 1.2), (20, .8), (7.5, .7), (12.5, .4), (2.5, .3)]
V6 = [(6, 2), (12, 2), (18, 1.5), (24, 1), (3, .5), (9, .5)]
I4 = [(4, 2), (8, 2), (12, 1.5), (16, .8), (2, .4), (6, .3)]
WHINE = [(1, 2), (2, 1.5)]
V12 = [(3, 2), (6, 1.5), (9, 1.5), (12, 1), (4.5, .7), (1.5, .5)]
I6 = [(3, 1.2), (6, 2), (9, .8), (12, 1.2), (18, .8)]
FOUR = [(2, .5), (4, 2), (6, .5), (8, 2), (12, 1.2)]
RALLY = [(2, .8), (4, 2), (6, .8), (8, 2), (10, .5), (12, 1.2)]
V8 = [(4, 1), (8, 2), (12, 1), (16, 2), (24, 1)]
TWO_STROKE = [(1, 2), (2, 2), (3, 1.5), (4, 1), (5, .6), (6, .5)]                         # one cylinder, fires every turn
SHAFT = [(2, 1.5), (3, 1.5), (4, 2), (5, 1), (6, 1), (8, 1)]                           # of the propeller shaft
# stretches: recording, load, rough (second, rpm) anchors, how far the true pitch may be from them (0: as given)[, options:
#   slow: played at this speed, dark: (Hz, dB) treble taken off, notch: (from, to) second whose whistle is removed,
#   near: (how much, at most dB) the tone is brought to that of the clip's other stretches]
# Per bank: orders, hp (rumble below this goes), revs (idle, redline), segs; and if needed unit (pitch values per rpm: 120
# engine cycles, 60 turns, 1 as given), nfft (analysis window: longer for low engines), even / evenby (from these rpm on,
# bring the tone of stretches together: how much, at most dB), lift ((Hz, dB): treble lift for a recording made in a cabin),
# clip (the untouched seconds Ethan picked by ear: they stay as recorded, help from elsewhere is brought to their tone).
ROTOR = [(1, 1)]
SR71 = [(61.0, 100), (68.6, 100)]
BANKS = {
    'sports': dict(orders=V10, hp=35, revs=(795, 7500), even=2500, segs=[
        ('hur2', .3, [(.2, 793), (2.4, 793)], 0),
        ('hur2', 1, [(2.64, 900), (2.88, 1359), (3.12, 1841), (3.36, 1919), (3.6, 2176), (3.84, 2841), (4.08, 3708), (4.32, 4360), (4.56, 5291), (4.8, 6254), (5.04, 7053), (5.2, 7100)], .08),
        ('hur2', 1, [(5.36, 5450), (5.52, 5604), (6, 6521), (6.48, 7239), (6.54, 7250)], .08),
        ('hur2', 1, [(6.66, 5850), (6.96, 6061), (7.68, 6764), (8.15, 7089)], .08),
        ('hur2', 1, [(8.3, 5950), (8.64, 5998), (9.1, 6254)], .08),
        ('hur2', 1, [(12.2, 5450), (12.48, 5752), (12.96, 6221)], .08),
        ('hur2', 1, [(18.6, 2990), (19.06, 3358), (19.54, 3928), (20.02, 4691), (20.7, 5545)], .08),
        ('hur2', 1, [(21.05, 4530), (21.46, 4892), (22.1, 5350)], .08),
        ('hur2', 0, [(29.76, 4700), (30.05, 3500), (30.6, 2100)], .16),
        ('hur2', 0, [(35.35, 6200), (36.0, 3900)], .16),
        ('hur2', 0, [(36.6, 6000), (37.2, 3700)], .16),
        ('hur2', 0, [(38.02, 6300), (38.8, 3500), (39.4, 2000)], .16),
        ('hur2', 0, [(16.4, 3689), (16.9, 3375), (17.6, 2962), (18.3, 2950)], .08)]),
    'race': dict(orders=V6, hp=130, revs=(4640, 12700), even=5000, segs=[
        ('alonso', .3, [(11.2, 4640), (29, 4640)], .03),
        ('f1sil', 1, [(10.1, 9950), (10.5, 9906), (11.0, 10697)], .06),
        ('f1sil', 1, [(11.3, 11900), (12.0, 13205)], .07),
        ('f1sil', 1, [(12.2, 12400), (12.6, 12000), (13.1, 11400)], .07),
        ('f1sil', 1, [(15.7, 9900), (16, 11014), (16.5, 11481), (17, 12005), (17.5, 12591), (18.1, 13000)], .06),
        ('f1sil', 1, [(23.2, 7150), (23.5, 7373), (24, 8148), (24.5, 9144), (25, 10550), (25.4, 11300)], .06),
        ('f1sil', 1, [(28.4, 7200), (29, 8237), (29.5, 8963), (29.9, 9500)], .06),
        ('f1sil', 1, [(93.0, 8123), (93.5, 8800), (94, 9845), (94.5, 11254), (94.9, 12500)], .06),
        ('f1sil', 1, [(95.3, 12000), (96, 12304), (96.5, 11913)], .06),
        ('f1sil', 1, [(71, 10846), (71.5, 11552), (72.2, 12266)], .06),
        ('f1sil', 0, [(18.5, 11552), (19, 9430), (19.5, 7999), (20, 6950)], .09),
        ('f1sil', 0, [(89.3, 11700), (89.5, 10913), (90, 8481)], .09),
        ('f1sil', 0, [(13.2, 11200), (13.5, 9785), (14.0, 8287)], .09),
        ('f1sil', 0, [(74, 11931), (74.5, 9785)], .09),
        ('f1sil', .3, [(20.7, 7250), (21.4, 6817)], .06),
        ('f1sil', .3, [(91.6, 8200), (92, 8854), (92.5, 8186), (93, 8123)], .06)]),
    # The Kawasaki alone, as recorded: only the rumble under 40 Hz goes. Idle, the four revs, the slow climb to 4500 rpm.
    'sport': dict(orders=I4, hp=40, revs=(1290, 4800), segs=[
        ('zx6r', .3, [(30.2, 1250), (33, 1290), (35.6, 1290)], .05),
        ('zx6r', .7, [(20.45, 1440), (20.8, 1919), (21, 2199), (21.4, 2325), (21.8, 2622), (22, 2817), (22.4, 2773), (22.8, 2932), (23, 3360), (23.4, 3788), (23.8, 4071), (24.6, 4305), (26, 4271), (26.8, 4445), (27.25, 4481)], .06),
        ('zx6r', 1, [(15.28, 1700), (15.36, 3000), (15.5, 6000)], .2),
        ('zx6r', 1, [(17.30, 1700), (17.38, 3000), (17.5, 5700)], .2),
        ('zx6r', 1, [(18.95, 1700), (19.05, 3000), (19.22, 6100)], .2),
        ('zx6r', 1, [(28.72, 1500), (28.82, 3000), (28.96, 5700)], .2),
        ('zx6r', 0, [(15.6, 6000), (15.9, 3700), (16.15, 2000)], .2),
        ('zx6r', 0, [(17.56, 5700), (17.8, 3900), (18.0, 2500)], .2),
        ('zx6r', 0, [(19.3, 6200), (19.6, 4200), (19.9, 2200)], .2),
        ('zx6r', 0, [(29.04, 5700), (29.3, 4000), (29.55, 2500)], .2),
        ('zx6r', 0, [(27.32, 4400), (27.6, 3004), (27.95, 1700)], .1)]),
    # F-16 engine on the test stand. load 0: idle, spooling up, winding down; load 1: afterburner (its whine is drowned)
    'jet': dict(orders=WHINE, hp=40, revs=(1800, 3950), raw=1.15, hop=2400, segs=[
        ('f110', 0, [(242, 1800), (251.2, 1800)], .02),
        ('f110', 0, [(257.2, 1800), (257.6, 1800), (262, 2350), (266, 2900), (271, 3150), (276, 3580), (283.1, 3950)], .06),
        ('f110', 0, [(319.2, 3850), (321, 3400), (323.3, 2350), (325.6, 1900)], .10),
        ('f110', 1, [(285, 3950), (303.6, 3950)], 0)]),
    # ---- picked untouched on 2026-12-24: the seconds in `clip` as recorded, the rest only where the clip lacks a state
    # Inline-six diesel truck: idles, pulls away through the gears, drives off
    'truck': dict(orders=I6, nfft=12288, hp=30, revs=(760, 1960), clip=('fs_kyA', 8.5, 23.5), segs=[
        ('fs_kyA', .3, [(.3, 740), (4.3, 770), (8.8, 772)], .04),
        ('fs_kyA', 1, [(12.0, 945), (12.5, 1130), (12.96, 1330), (14.04, 1554), (15.12, 1881), (16.2, 1881), (17.3, 2042), (17.6, 2000)], .06),
        ('fs_kyA', 1, [(18.3, 1600), (19.44, 1773), (20.5, 1942), (21.25, 1970)], .05),
        ('fs_kyA', 0, [(21.95, 1400), (23.76, 1478), (25.8, 1526)], .05),
        ('fs_kyA', 0, [(57.9, 1190), (60, 1337), (61.2, 1405), (62.4, 1590), (62.8, 1560)], .06)]),
    # Leopard 2A5, V12 diesel, tracks rattling
    'tank': dict(orders=V12, nfft=12288, hp=30, revs=(1235, 2600), clip=('c_leo', 94.6, 106.1), segs=[
        ('c_leo', .3, [(56.75, 1245), (59.7, 1240)], .04),
        ('c_leo', 1, [(60, 1278), (60.6, 1766), (61.2, 2018), (62, 2182), (62.25, 2170)], .06),
        ('c_leo', 1, [(69.2, 1400), (69.54, 1679), (70.6, 2099), (71.2, 2158)], .06),
        ('c_leo', 1, [(95.0, 1350), (95.44, 1846), (96.4, 2333), (98.3, 2537), (101.1, 2667), (101.6, 2660)], .07),
        ('c_leo', 0, [(102.0, 2579), (103, 2386), (104.8, 2194), (106.3, 2030)], .05),
        ('c_leo', 0, [(76.7, 1650), (77.6, 1717), (78.4, 1750)], .05)]),
    # Honda CRM 250 two-stroke, revved on its stand
    'dirt': dict(orders=TWO_STROKE, unit=60, hp=30, revs=(1180, 8700), clip=('fs_crm2', 9, 23.2), segs=[
        ('fs_crm2', .3, [(19.4, 1200), (21.3, 1150)], 0),
        ('fs_crm2', 1, [(3.14, 2300), (3.42, 5200)], .2),
        ('fs_crm2', 1, [(12.0, 3100), (12.18, 5800)], .15),
        ('fs_crm2', 1, [(12.44, 5250), (12.72, 7960)], .12),
        ('fs_crm2', 1, [(12.85, 7000), (15.15, 8925)], .1),
        ('fs_crm2', 1, [(21.95, 5400), (22.14, 5872), (22.35, 5250), (22.95, 4200)], .1),
        ('fs_crm2', 0, [(4.2, 5875), (5.3, 3700)], .08),
        ('fs_crm2', 0, [(5.65, 5315), (6.7, 3300)], .08),
        ('fs_crm2', 0, [(9.6, 6868), (11.7, 2911)], .12),
        ('fs_crm2', 0, [(15.2, 8925), (16.95, 4572)], .1),
        ('fs_crm2', 0, [(17.25, 5227), (18.7, 3400)], .08)]),
    # VW Golf 6 with a sports exhaust. Idle standing still; everything else driven
    'hatch': dict(orders=FOUR, hp=30, revs=(845, 6150), clip=('c_golf6', 48.4, 63.4), segs=[
        ('c_golf6', .3, [(17.5, 842), (20.4, 835)], .03),
        ('c_golf6', .3, [(14.2, 1160), (15.2, 1010), (16.4, 902), (17.4, 845)], .04),
        ('c_golf6', 1, [(49.3, 1800), (50.02, 2647), (50.78, 4175), (51.54, 5976), (52.3, 6689), (52.7, 6700)], .07),
        ('c_golf6', 1, [(53.06, 4532), (53.82, 5285), (54.4, 5520)], .06),
        ('c_golf6', 1, [(60.0, 2400), (60.66, 4008), (61.42, 4919), (62.18, 5591), (62.7, 5850)], .07),
        ('c_golf6', 1, [(63.1, 4480), (63.7, 4555), (64.46, 4770), (64.9, 4760)], .05),
        ('c_golf6', 0, [(55.4, 3480), (56.1, 3183), (56.86, 2800), (57.62, 2620), (58.3, 2540)], .05),
        ('c_golf6', 0, [(65.0, 4731), (65.92, 4292), (66.84, 3874), (68.22, 3551), (69.6, 3076)], .05),
        ('c_golf6', 0, [(70.6, 3980), (71.44, 3391), (72.36, 2665), (73.28, 2001), (74.2, 1427)], .06),
        ('c_golf6', .3, [(58.9, 1960), (59.6, 1950)], .05)]),
    # BMW X5 M, V8, driven flat out. Idle and the last of the lift-off: a second X5 M standing still
    'suv': dict(orders=V8, hp=30, revs=(684, 5550), clip=('c_x5mf', 46.5, 61.5), segs=[
        ('c_x5m', .3, [(10.0, 655), (10.7, 693), (11.6, 692)], .03),
        ('c_x5m', .3, [(12.2, 672), (12.9, 689), (14.9, 685)], .03),
        ('c_x5mf', 1, [(46.65, 2050), (47.1, 2516), (47.7, 4052), (48.3, 5624)], .07),
        ('c_x5mf', 1, [(48.75, 4450), (49.5, 5208), (50.1, 5950)], .05),
        ('c_x5mf', 1, [(50.6, 4340), (51.3, 4725), (52.5, 5371), (53.7, 5950)], .05),
        ('c_x5mf', 1, [(54.2, 4900), (54.9, 5103), (56.4, 5530), (58.2, 6000)], .05),
        ('c_x5mf', 1, [(58.7, 5100), (61.2, 5250)], .05),
        ('c_x5mf', 0, [(38.3, 2690), (39.24, 2873), (40.28, 3086), (41.7, 3330)], .05),
        ('c_x5mf', 0, [(42.4, 2606), (43.92, 2771), (46.0, 2978)], .05),
        ('c_x5mf', 0, [(50.6, 4340), (51.3, 4725), (52.5, 5371), (53.7, 5950)], .05, dict(dark=(500, -12))),
        ('c_x5mf', 0, [(48.75, 4450), (49.5, 5208), (50.1, 5950)], .05, dict(dark=(500, -12))),
        ('c_x5mf', 0, [(31.45, 2240), (31.84, 2911), (32.08, 3723), (32.32, 4363)], .07, dict(dark=(500, -12))),
        ('c_x5m', 0, [(32.3, 2950), (32.7, 2193), (32.94, 1680), (33.18, 1210), (33.35, 920)], .1)]),
    # Toyota Corolla AE86 on a winter rally stage: comes in off the throttle, leaves flat out. Idle: a Subaru WRX STI
    'rally': dict(orders=RALLY, hp=30, revs=(1390, 8100), clip=('c_ae86', 2, 17), segs=[
        ('c_sti2', .3, [(78.8, 1396), (81.9, 1396)], .03),
        ('c_ae86', 1, [(8.16, 3720), (8.3, 5000), (8.45, 6350), (8.62, 6400)], .1),
        ('c_ae86', 1, [(9.3, 5420), (9.76, 5162), (10.4, 5625), (11.04, 6263), (11.7, 6440), (12.0, 6990), (12.3, 8070), (12.45, 7800), (12.95, 7848)], .05),
        ('c_ae86', 1, [(13.3, 5400), (13.92, 5650), (14.44, 6538), (14.6, 7000)], .05),
        ('c_ae86', 1, [(14.4, 6500), (14.88, 7890), (15.4, 8330), (16.16, 8018), (16.8, 8260)], .05, dict(near=(.75, 18))),       # already far off and dull
        ('c_ae86', 0, [(6.95, 5850), (7.24, 4814), (7.48, 4011), (7.72, 3359), (7.95, 3080)], .06),
        ('c_ae86', 0, [(4.05, 8400), (4.32, 7358), (4.62, 6300)], .06),
        ('c_ae86', 0, [(5.2, 7450), (5.6, 6130), (5.92, 5331), (6.2, 4900)], .06)]),
    # Airbus H135, standing ten metres away. Pitch: rotor speed in %. load 0: ground idle, winding up, full speed; load 1: blades pulling, lifting off
    'heli': dict(orders=ROTOR, unit=1, hop=2400, hp=30, revs=(72, 100), clip=('c_h135', 91.5, 106.3), segs=[
        ('c_h135', 0, [(29.5, 72), (49.3, 72)], 0),
        ('c_h135', 0, [(50.3, 72), (52, 75), (55, 88), (58, 99), (60, 100), (62, 100)], 0),
        ('c_h135', 0, [(62, 100), (86, 100)], 0),
        ('c_h135', 1, [(92.5, 100), (106.2, 100)], 0)]),
    # Radial-engined biplane of the 1950s, on the ground (film sound library; mains hum notched out)
    'stunt': dict(orders=SHAFT, unit=60, nfft=8192, hp=40, hum=60, revs=(1430, 2340), clip=('bi08', 44, 59), segs=[
        ('bi08', .3, [(47.4, 1500), (48.3, 1444), (50.2, 1430)], .04),
        ('bi08', 1, [(44.35, 1330), (44.8, 1546), (45.3, 1740), (45.8, 1748)], .06),
        ('bi08', 1, [(50.3, 1477), (50.8, 1655), (51.3, 1838), (52.3, 1950), (52.8, 2136)], .05),       # flying off: past here it turns dull within a second, at the same revs
        ('bi08', 1, [(54.6, 2360), (58.9, 2350)], .03),
        ('bi08', 0, [(41.95, 2330), (43.7, 2100)], .06),
        ('bi08', 0, [(45.8, 1748), (46.8, 1610), (47.4, 1500)], .05)]),
    # The seven seconds of roar in the Air Force's SR-71 film (its flyby whistle falls until 64.7 s: notched out up to there).
    # load 1: as recorded, at full afterburner. load 0: the same roar slower and darker, down to idle. Pitch: % of full
    'blackbird': dict(orders=ROTOR, unit=1, hop=2400, hp=30, revs=(66, 100), clip=('c_sr4', 61.6, 69), segs=[
        ('c_sr4', 0, SR71, 0, dict(slow=.66, dark=(420, -20), notch=(60, 64.7))),
        ('c_sr4', 0, SR71, 0, dict(slow=.82, dark=(700, -13), notch=(60, 64.7))),
        ('c_sr4', 0, SR71, 0, dict(dark=(1100, -7), notch=(60, 64.7))),
        ('c_sr4', 1, SR71, 0, dict(notch=(60, 64.7)))]),
    # ---- picked on 2026-12-24 as they follow the throttle on the listening page
    # Boeing 747: spooling up at the end of the runway and roaring past (one recording); idle: a 747 about to taxi. Pitch: fan tone in Hz
    'airliner': dict(orders=WHINE, unit=1, hop=2400, hp=30, revs=(338, 930), segs=[
        ('c_luf', 0, [(3, 340), (24, 340)], 0),
        ('fs_b747', 0, [(.1, 442), (.84, 457), (1.58, 547), (2.32, 653), (3.06, 726), (3.8, 772), (4.54, 798), (6.02, 816), (8.98, 845)], .03),
        ('fs_b747', 0, [(18.5, 910), (21, 930), (32.5, 930)], 0)]),
    # B-2 Spirit: standing with its engines running, throttle up and down, then rolling away with its exhaust towards the microphone
    'stealth': dict(orders=[(1, 1.5), (2, 1), (3, 2)], unit=1, hop=2400, hp=40, revs=(1330, 2020), segs=[
        ('c_b24', 0, [(214.7, 1335), (251.2, 1335)], .03),
        ('c_b24', 0, [(251.75, 2000), (253.6, 2020), (254.9, 1944), (256.2, 1652), (257.4, 1350), (258.1, 1305), (262, 1335)], .04),
        ('c_b24', 1, [(263.8, 2020), (274.6, 2020)], 0)]),
    # Cessna 172, heard from the cabin: idle on the runway, the take-off, the climb, and the engine check before it
    'prop': dict(orders=[(2, 2), (4, 2), (6, 1.5), (8, 1)], unit=60, nfft=8192, hp=30, lift=(220, 12), revs=(1143, 2380), segs=[
        ('fs_c172v', .3, [(3.4, 1143), (17.3, 1143)], .02),
        ('fs_c172v', 1, [(18.2, 1155), (18.7, 1284), (19.26, 1540), (19.54, 1720), (19.82, 1891), (20.38, 2062), (21.22, 2220), (22.34, 2331), (23, 2350)], .04),
        ('fs_c172v', 1, [(23, 2350), (24.6, 2378), (38.3, 2382)], .02),
        ('fs_c172t', 1, [(21.6, 1070), (22.4, 1167), (23.3, 1319), (24.2, 1499), (25.1, 1627), (26, 1718), (27.8, 1758), (28.7, 1742)], .03),
        ('fs_c172v', .3, [(42, 2410), (56, 2422)], .02),
        ('fs_c172t', 0, [(32.9, 1545), (34.1, 1499), (35.9, 1440), (36.8, 1368)], .04),
        ('fs_c172t', 0, [(40, 1240), (50, 1250)], .03)]),
}


def load(folder, key):
    raw = folder / f'{key}.f32'
    if raw.exists():
        return np.fromfile(raw, '<f4')
    data = subprocess.run(['ffmpeg', '-v', 'error', '-i', folder / RECORDINGS[key], '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], check=True, stdout=subprocess.PIPE).stdout
    return np.frombuffer(data, '<f4')


def track(x, anchors, orders, tol, unit, hop=.01, nfft=4096, pen=.02, M=161):
    """Pitch near rough anchors: harmonic comb score of each frame, then the smoothest path through them."""
    t = np.arange(anchors[0][0], anchors[-1][0], hop)
    c = np.exp(np.interp(t, [a[0] for a in anchors], [np.log(a[1] / unit) for a in anchors]))
    g = np.linspace(-tol, tol, M); r = np.exp(g); Z = nfft * 4
    fr = np.fft.rfftfreq(Z, 1 / SR); win = np.hanning(nfft); E = np.zeros((len(t), M)); top = 6000 if unit > 1 else 9000
    for i, ti in enumerate(t):
        k = int(ti * SR) - nfft // 2; s = x[max(0, k):k + nfft].astype('f8'); s = np.pad(s, (0, nfft - len(s)))
        l = np.log(np.abs(np.fft.rfft(s * win, Z)) ** 2 + 1e-10); hi = int(top / fr[1]); l = l[:hi]
        l = np.clip(l - np.convolve(l, np.ones(161) / 161, 'same'), -2, 4)
        for o, w in orders:
            E[i] += w * np.interp(c[i] * r * o, fr[:hi], l)
    E /= sum(w for _, w in orders); D = E[0].copy(); back = []
    for i in range(1, len(t)):
        best = np.full(M, -1e9); arg = np.zeros(M, int)
        for o in range(-10, 11):
            j = np.arange(M) + o; v = np.where((j >= 0) & (j < M), D[np.clip(j, 0, M - 1)] - pen * o * o, -1e9)
            m = v > best; best = np.where(m, v, best); arg = np.where(m, j, arg)
        back.append(arg); D = E[i] + best
    p = [int(D.argmax())]
    for a in back[::-1]:
        p.append(a[p[-1]])
    p = np.array(p[::-1]); f = np.exp(signal.savgol_filter(np.log(c * r[p]), 9, 2))
    return t, f, float(np.median(E[np.arange(len(t)), p]))


def envelope(x):
    return np.sqrt(np.convolve(np.pad(x ** 2, (2400, 2400), 'edge'), np.ones(4800) / 4800, 'same')[2400:-2400] + 1e-12)


def bands(x, edges):
    """Level in dB per band, 0 = their mean power."""
    f, p = signal.welch(x, SR, nperseg=min(4096, len(x))); o = []
    for a, c in zip(edges[:-1], edges[1:]):
        m = (f >= a) & (f < c); o.append(p[m].mean() if m.any() else np.interp((a * c) ** .5, f, p))
    o = 10 * np.log10(np.array(o) + 1e-12); return o - 10 * np.log10(np.mean(10 ** (o / 10)))


def shape(x, freqs, db, n=1024):
    """Linear-phase filter: db at freqs, straight lines in log frequency between them."""
    F = np.fft.rfftfreq(n, 1 / SR); h = np.roll(np.fft.irfft(10 ** (np.interp(np.log(F + 1), np.log(freqs), db) / 20)), n // 2) * np.hanning(n)
    return signal.fftconvolve(x, h, 'same').astype('f4')


def treble(x, hz, db):
    F = np.maximum(np.fft.rfftfreq(2048, 1 / SR), 1)
    return signal.fftconvolve(x, np.roll(np.fft.irfft(10 ** (db / 20 / (1 + (hz / F) ** 2))), 1024) * np.hanning(2048), 'same').astype('f4')


def unwhistle(x, t0, a, b):
    """Take the loudest whistle between 1.8 and 3.4 kHz out of seconds a to b of x (which starts at t0): follow it, turn it down to its surroundings."""
    n, hop = 4096, 1024; f, t, Z = signal.stft(x, SR, nperseg=n, noverlap=n - hop); lo, hi = np.searchsorted(f, (1800, 3400)); P = np.abs(Z)
    y = 10 * np.log10(P[lo:hi] ** 2 + 1e-12); y = y - signal.medfilt2d(y.astype('f8'), (31, 1)); D = y[:, 0].copy(); back = []
    for i in range(1, y.shape[1]):
        v = np.stack([np.roll(D, o) - .3 * o * o for o in range(-3, 4)]); k = v.argmax(0); back.append(np.arange(hi - lo) - (k - 3)); D = v.max(0) + y[:, i]
    p = [int(D.argmax())]
    for k in back[::-1]:
        p.append(int(np.clip(k[p[-1]], 0, hi - lo - 1)))
    for i, k in enumerate(p[::-1]):
        if a <= t[i] + t0 < b:
            c = k + lo; Z[c - 5:c + 6, i] *= np.minimum(1, np.median(P[c - 30:c + 31, i]) / np.maximum(P[c - 5:c + 6, i], 1e-9))
    return signal.istft(Z, SR, nperseg=n, noverlap=n - hop)[1][:len(x)].astype('f4')


def build(name, folder, out):
    b = BANKS[name]; unit = b.get('unit', 1 if b['orders'] is WHINE else 120); hop = b.get('hop', 480); meta = []; pcm = []; asis = []; clip = b.get('clip')
    for key, ld, anchors, tol, *opt in b['segs']:
        x = load(folder, key); opt = opt[0] if opt else {}
        if tol:
            t, f, score = track(x, anchors, b['orders'], tol, unit, nfft=2048 if anchors[-1][0] - anchors[0][0] < .3 else b.get('nfft', 4096))
        else:
            t = np.arange(anchors[0][0], anchors[-1][0], .01); f = np.interp(t, [a[0] for a in anchors], [a[1] / unit for a in anchors]); score = 0
        s0 = int(t[0] * SR); seg = x[s0:int(t[-1] * SR)]
        hp = 90 if key == 'alonso' else 240 if key == 'f1sil' and ld == 1 else b['hp']
        pre = x[max(0, s0 - 4800):s0 + len(seg)]
        for h in range(b.get('hum', 0), 301, 60) if b.get('hum') else ():
            pre = signal.sosfiltfilt(signal.tf2sos(*signal.iirnotch(h, 30, SR)), pre)
        seg = signal.sosfilt(signal.butter(4, hp, 'hp', fs=SR, output='sos'), pre)[-len(seg):].astype('f4')
        if 'notch' in opt:
            seg = unwhistle(seg, t[0], *opt['notch'])
        if 'dark' in opt:
            seg = treble(seg, *opt['dark'])
        if 'slow' in opt:
            k = round(opt['slow'] * 100); seg = signal.resample_poly(seg, 100, k).astype('f4'); f = np.interp(np.arange(int(len(f) * 100 / k)) * k / 100, np.arange(len(f)), f) * k / 100
        meta.append(dict(load=ld, f=f)); pcm.append(seg); asis.append(bool(clip) and 'near' not in opt and key == clip[0] and clip[1] - .5 <= (t[0] + t[-1]) / 2 <= clip[2] + .5)
        db = 20 * np.log10(np.sqrt(np.mean(seg ** 2)))
        print(f'{name} {key} {t[0]:.2f}-{t[-1]:.2f} load {ld}: {f[0] * unit:.0f} -> {f[-1] * unit:.0f}, pitch score {score:.2f}, {db:.1f} dB')
    if b.get('lift'):
        pcm = [treble(s, *b['lift']) for s in pcm]
    if clip and b['orders'] is not ROTOR:                # bring help from other seconds to the tone of the clip (same throttle: at most 10 dB; else half-way, 6 dB)
        ed = np.geomspace(45, 14000, 11); mid = np.sqrt(ed[1:] * ed[:-1]); tone = [bands(s, ed) for s in pcm]
        for i, m in enumerate(meta):
            if asis[i]:
                continue
            same = [j for j in range(len(pcm)) if asis[j] and meta[j]['load'] == m['load']]
            ref = same or [j for j in range(len(pcm)) if asis[j] and meta[j]['load'] == 0] or [j for j in range(len(pcm)) if asis[j]]
            k, most = b['segs'][i][4]['near'] if len(b['segs'][i]) > 4 and 'near' in b['segs'][i][4] else (1, 10) if same else (.5, 6); w = [len(pcm[j]) for j in ref]; g = np.clip(k * (np.average([tone[j] for j in ref], 0, w) - tone[i]), -most, most)
            pcm[i] = shape(pcm[i], mid, g); print(f'  {b["segs"][i][0]} {b["segs"][i][2][0][0]} load {m["load"]}: tone', ' '.join(f'{v:+.0f}' for v in g))
    if b.get('even'):                                    # even out the tone between stretches with the same throttle (half-way, at most 8 dB)
        ed = np.geomspace(90, 14000, 16); mid = np.sqrt(ed[1:] * ed[:-1]); tone = [bands(s, ed) for s in pcm]
        for i, m in enumerate(meta):
            if m['f'][0] * 120 < b['even']:
                continue
            ref = np.median([tone[j] for j, q in enumerate(meta) if q['load'] == m['load'] and q['f'][-1] * 120 > 2500], 0)
            part, most = b.get('evenby', (.65, 8)); pcm[i] = shape(pcm[i], mid, np.clip(part * (ref - tone[i]), -most, most))
    n = 0
    for i, m in enumerate(meta):
        if b.get('raw'):
            pcm[i] = pcm[i] * b['raw']
        else:                                            # level at the pitch values' times, straight lines between them
            e = envelope(pcm[i])[::480][:len(m['f'])]; pcm[i] = pcm[i] / np.interp(np.arange(len(pcm[i])) / 480, np.arange(len(e)), e) * .1
        m.update(start=n, len=len(pcm[i])); n += len(pcm[i])
        m['f'] = [float(f'{v:.5g}') for v in m['f'][::hop // 480]]
    x = np.concatenate(pcm).astype('<f4'); print(f'{name}: {n / SR:.1f} s, peak {np.abs(x).max():.2f}, over 1: {(np.abs(x) > 1).sum()}')
    x = np.clip(x, -1, 1); out.mkdir(parents=True, exist_ok=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-fflags', '+bitexact', '-c:a', 'libopus', '-b:a', '128k', '-application', 'audio', out / f'{name}.webm'], input=x.tobytes(), check=True)
    (out / f'{name}.json').write_text(json.dumps(dict(hop=hop, f0=round(b['revs'][0] / unit, 4), f1=round(b['revs'][1] / unit, 4), samples=n, segs=[dict(load=m['load'], start=m['start'], len=m['len'], f=m['f']) for m in meta]), separators=(',', ':')) + '\n')
    if os.environ.get('YR_KEEP_PCM'):
        x.tofile(Path(os.environ['YR_KEEP_PCM']) / f'{name}.f32')
    print(f'{name}: {(out / f"{name}.webm").stat().st_size + (out / f"{name}.json").stat().st_size} bytes')


if __name__ == '__main__':
    args = sys.argv[1:]; out = Path(__file__).resolve().parent.parent / 'game/assets/audio/banks'
    if '--out' in args:
        i = args.index('--out'); out = Path(args[i + 1]); del args[i:i + 2]
    for name in args[1:] or BANKS:
        build(name, Path(args[0]), out)
