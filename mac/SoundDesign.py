#!/usr/bin/env python3
"""Build 01's local foley bank. Usage: python3 SoundDesign.py <output directory>

All excitations are deterministic noise. Narrow, short resonances suggest
materials, wider ones suggest airflow. There are no recordings or note tracks.
"""
import argparse
import math
import random
import sys
import wave
from array import array
from pathlib import Path

RATE = 44100
CONTROL = 32


def frames(seconds):
    return round(RATE * seconds)


class Scene:
    def __init__(self, duration, name):
        self.rng = random.Random("01/sound/" + name)
        self.left = array("d", [0.0]) * frames(duration)
        self.right = array("d", [0.0]) * frames(duration)

    def texture(self, q, *points):
        """A moving source. Each point is (seconds, centre Hz, pressure, pan)."""
        # Difference of two noise samples excites a pair of damped poles.
        # Compensate for noise bandwidth so a moving filter doesn't jump in
        # volume. Interpolate pressure per sample, even for very short ticks.
        x1 = x2 = y1 = y2 = 0.0
        noise = self.rng.random
        left, right = self.left, self.right
        for start, end in zip(points, points[1:]):
            a, b = frames(start[0]), frames(end[0])
            if b <= a:
                continue
            length = b - a
            for first in range(a, min(b, len(left)), CONTROL):
                last = min(first + CONTROL, b, len(left))
                u = ((first + last) * 0.5 - a) / length
                u = u * u * (3 - 2 * u)
                hz = start[1] * (end[1] / start[1]) ** u
                angle = math.tau * hz / RATE
                damping = math.sin(angle) / (2 * q)
                inv = 1 / (1 + damping)
                drive = math.sqrt(3 * damping * inv)
                feedback = 2 * math.cos(angle) * inv
                decay = (1 - damping) * inv
                pan = start[3] + (end[3] - start[3]) * u
                gl, gr = math.sqrt((1 - pan) * 0.5), math.sqrt((1 + pan) * 0.5)
                dp = (end[2] - start[2]) / length
                pressure = start[2] + (first - a) * dp
                for i in range(first, last):
                    x = noise() * 2 - 1
                    y = drive * (x - x2) + feedback * y1 - decay * y2
                    x2, x1, y2, y1 = x1, x, y1, y
                    sample = pressure * y
                    left[i] += gl * sample
                    right[i] += gr * sample
                    pressure += dp

    def fleck(self, start, duration, hz, level, pan, q=3.5):
        """A fine impact with a softer tail and a slightly darkening surface."""
        self.texture(q,
                     (start, hz, 0, pan),
                     (start + duration * .09, hz, level, pan),
                     (start + duration * .33, hz * .95, level * .32, pan),
                     (start + duration, hz * .78, 0, pan * .78))

    def reflections(self):
        # Low-energy early returns place the event just beyond the screen.
        dry_l, dry_r = self.left[:], self.right[:]
        for delay, amount, cross in ((.013, .115, True), (.022, .081, False),
                                     (.037, -.054, True), (.062, .034, False)):
            n = frames(delay)
            l, r = (dry_r, dry_l) if cross else (dry_l, dry_r)
            for i in range(n, len(l)):
                self.left[i] += amount * l[i - n]
                self.right[i] += amount * r[i - n]

    def loop(self, duration):
        # Shift the seam into the middle of continuous material. At frame 0
        # we hear exactly the sample that originally followed the last frame.
        length = frames(duration)
        overlap = len(self.left) - length
        for channel in (self.left, self.right):
            for i in range(overlap):
                angle = (math.pi / 2) * i / (overlap - 1)
                channel[i] = (channel[length + i] * math.cos(angle)
                              + channel[i] * math.sin(angle))
            del channel[length:]

    def export(self, path, peak_db, looping=False):
        if not looping:
            self.reflections()
            fade = frames(.028)
            for i in range(fade):
                level = .5 - .5 * math.cos(math.pi * i / fade)
                self.left[-i-1] *= level
                self.right[-i-1] *= level
        peak = max(max(map(abs, self.left)), max(map(abs, self.right)))
        scale = 32767 * (10 ** (peak_db / 20)) / max(peak, 1e-10)
        pcm = array("h")
        for l, r in zip(self.left, self.right):
            pcm.append(round(l * scale))
            pcm.append(round(r * scale))
        if sys.byteorder != "little":
            pcm.byteswap()
        if path.is_symlink():
            raise ValueError("Refusing to replace a symbolic link: " + str(path))
        with wave.open(str(path), "wb") as out:
            out.setparams((2, 2, RATE, 0, "NONE", "not compressed"))
            out.writeframes(pcm.tobytes())


def wake(s):
    s.fleck(.006, .029, 3500, .45, -.03, 2.4)
    s.texture(4.5, (0, 190, 0, 0), (.019, 165, .58, 0),
              (.074, 120, .24, 0), (.23, 92, 0, 0))
    for side in (-1, 1):
        s.texture(8, (.009, 690, 0, 0), (.057, 1790, .19, side * .36),
                  (.114, 3650, .085, side * .65), (.39, 5200, 0, side * .78))
        s.fleck(.083 + side * .007, .48, 5100, .071, side * .6, 17)


def sense(s):
    s.texture(1, (0, 460, 0, -.48), (.12, 600, .18, -.35),
              (.25, 1240, .21, .03), (.52, 830, .11, .27), (.82, 380, 0, .62))
    s.texture(12, (.067, 2210, 0, -.24), (.185, 2580, .11, -.15),
              (.296, 2690, .048, .28), (.73, 2430, 0, .62))
    s.fleck(.166, .31, 4120, .064, .14, 21)
    s.fleck(.183, .42, 238, .24, 0, 1.9)


def scan(s):
    s.texture(1.7, (0, 560, 0, -.48), (.31, 1050, .092, -.23),
              (1.09, 2450, .047, .33), (1.37, 830, 0, 0))
    # Irregular clusters bunch together as the dates resolve.
    for i in range(28):
        u = (i + s.rng.uniform(.1, .85)) / 28
        position = 1 - (1 - u) ** 1.47
        s.fleck(.036 + 1.164 * position, s.rng.uniform(.012, .038),
                s.rng.uniform(1850, 5200), s.rng.uniform(.064, .20),
                1.38 * position - .69, s.rng.uniform(2, 6))
    s.fleck(1.246, .053, 1350, .26, .06)
    s.fleck(1.253, .185, 258, .32, 0, 2)


def portal(s):
    # The horizon passes the listener at 1.55 s. Pressure builds inward,
    # drops just before the crossing, then spills out to the sides.
    s.texture(2.2, (0, 64, 0, 0), (.76, 88, .16, 0), (1.33, 157, .38, 0),
              (1.474, 146, .021, 0), (1.55, 104, .74, 0),
              (1.62, 77, .46, 0), (2.32, 58, 0, 0))
    for side in (-1, 1):
        s.texture(1.35, (0, 260, 0, .86 * side), (.63, 620, .07, .5 * side),
                  (1.25, 1760, .21, .19 * side), (1.45, 3240, .01, .04 * side),
                  (1.55, 2100, .33, .17 * side), (1.76, 590, .24, .78 * side),
                  (2.48, 300, 0, .91 * side))
        s.texture(.84, (1.493, 6200, 0, 0), (1.551, 5360, .14, .28 * side),
                  (1.77, 3800, .07, .91 * side), (2.19, 2200, 0, .74 * side))
    for _ in range(65):
        u = s.rng.random() ** .48
        s.fleck(.09 + 1.29 * u, s.rng.uniform(.018, .069),
                s.rng.uniform(1700, 6900), .013 + .055 * u,
                s.rng.uniform(-1, 1) * (1 - .75 * u))


def arrive(s):
    s.texture(1.6, (0, 225, 0, 0), (.052, 139, .44, 0),
              (.26, 96, .17, 0), (.92, 77, 0, 0))
    for side in (-1, 1):
        s.texture(.73, (0, 990, 0, 0), (.22, 850, .14, .52 * side),
                  (.72, 460, .084, .79 * side), (1.68, 390, 0, .56 * side))
        s.fleck(.218 + .04 * side, 1.04, 2910, .046, side * .73, 6.5)


def retract(s):
    for side in (-1, 1):
        s.texture(3.1, (0, 3670, 0, .78 * side), (.101, 2750, .11, .55 * side),
                  (.29, 680, .18, .14 * side), (.382, 240, .055, 0),
                  (.51, 150, 0, 0))
    s.fleck(.381, .051, 1620, .21, 0)
    s.fleck(.393, .34, 126, .42, 0, 2.1)


def waterfront(s):
    # A distant urban wash, two slowly shifting air currents and scattered
    # slaps of water. No periodic tonal engine or repeated rhythmic event.
    rand = s.rng.uniform
    s.texture(.9, (0, 105, .16, 0), (5, 121, .11, -.18),
              (10, 93, .18, .2), (15.4, 114, .15, 0))
    for side in (-1, 1):
        air = [(i * 1.1, rand(225, 610), rand(.061, .149), side * rand(.49, .84))
               for i in range(15)]
        s.texture(.66, *air)
        for _ in range(9):
            t = rand(0, 14.6)
            length = rand(.47, 1.63)
            s.texture(.67, (t, 1270, 0, side * .43),
                      (t + length * .41, rand(1460, 3280), rand(.019, .054), side * .83),
                      (t + length, 810, 0, side * .72))
        for _ in range(54):
            s.fleck(rand(.12, 15.1), rand(.047, .275), rand(670, 4200),
                    rand(.012, .051), side * rand(.13, .94), rand(1.8, 5.7))
    s.texture(2.2, (2.6, 117, 0, -.62), (6.31, 241, .078, -.23),
              (7.85, 146, .061, .29), (12.3, 125, 0, .69))
    s.loop(14)


def power(s):
    # A pressure change in the centre, then the two edges of the lens open.
    s.texture(3, (0, 90, 0, 0), (.19, 135, .59, 0), (.55, 104, .28, 0), (1.42, 68, 0, 0))
    for side in [-1, 1]:
        s.texture(2, (0, 310, 0, 0), (.26, 520, .12, side*.12),
                  (.49, 1760, .18, side*.43), (1.27, 4700, 0, side*.93))
        s.fleck(.47+side*.008, .58, 2610, .10, side*.61, 18)
    s.fleck(.486, .08, 4420, .27, 0)


def locate(s):
    # Short irregular ticks sweep from the identity to the index.
    for i, t in enumerate([0, .074, .136, .179, .217, .244, .266, .294]):
        s.fleck(t, .031, 1660+220*i, .12+.015*i, -.73+i*.19, 6)
    s.texture(3, (0, 560, 0, -.62), (.19, 1100, .12, .08), (.44, 1820, 0, .63))
    s.fleck(.33, .22, 390, .39, .56, 4)


def seal(s):
    s.fleck(.001, .047, 3270, .31, .12, 6)
    s.fleck(.015, .28, 189, .64, 0, 4)
    s.fleck(.021, .33, 1780, .17, -.08, 13)


def unfold(s):
    for side in [-1, 1]:
        s.texture(1.2, (0, 740, 0, 0), (.046, 1570, .24, .26*side),
                  (.16, 2610, .12, .63*side), (.38, 4350, 0, .93*side))
        s.fleck(.113+side*.012, .14, 910, .09, side*.38)


def fire(s):
    # Three ignition delays match the ballistic launch in city.js.
    for t, pan in [(0, 0), (.58, -.44), (1.16, .44)]:
        k=t+1.14+t/.58*.10
        s.texture(7, (t, 780, 0, pan), (t+.09, 1260, .12, pan), (k-.06, 2640, 0, pan))
        s.fleck(k, .43, 135, .57, pan, 1.1)
        s.fleck(k, .17, 710, .21, pan, 1.6)
        for _ in range(46):
            s.fleck(k+s.rng.random()**2*.88, s.rng.uniform(.016,.083),
                    s.rng.uniform(1600,6100), .024+s.rng.random()*.065, pan+s.rng.uniform(-.43,.43))


def altitude(s, snow):
    for side in [-1, 1]:
        for i in range(2):
            hz=(370 if snow else 220)*(1+i*1.9)
            air=[(j*1.1, hz*s.rng.uniform(.51,1.37), s.rng.uniform(.026,.14)/(1+i),
                  side*s.rng.uniform(.24,.84)) for j in range(15)]
            s.texture(2 if snow else 4,*air)
        if snow:
            for _ in range(86):
                s.fleck(s.rng.uniform(.05,15.1), .13, s.rng.uniform(2600,5700),
                        s.rng.uniform(.005,.02), side*s.rng.random())
        else:
            s.texture(2, (1, 113, 0, side*.85),(6.8, 127,.11, side*.54),(12.6,78,0,-side*.71))
    s.loop(14)


def main():
    parser = argparse.ArgumentParser(description="Render 01's stereo interaction sounds.")
    parser.add_argument("directory", type=Path)
    output = parser.parse_args().directory.expanduser()
    output.mkdir(parents=True, exist_ok=True)
    for name, duration, peak, design in (
            ("wake", .65, -13, wake), ("sense", .85, -16, sense),
            ("scan", 1.5, -17, scan), ("portal", 2.5, -11, portal),
            ("arrive", 1.7, -15, arrive), ("return", .8, -16, retract),
            ("power", 1.48, -14, power), ("locate", .65, -18, locate),
            ("seal", .48, -18, seal), ("unfold", .46, -18, unfold),
            ("fire", 3.72, -16, fire),
            ("snow", 15.4, -21, lambda s: altitude(s, True)),
            ("sky", 15.4, -21, lambda s: altitude(s, False)),
            ("wind", 15.4, -21, waterfront)):
        scene = Scene(duration, name)
        design(scene)
        scene.export(output / (name + ".wav"), peak, looping=name in {"wind", "snow", "sky"})


if __name__ == "__main__":
    main()
