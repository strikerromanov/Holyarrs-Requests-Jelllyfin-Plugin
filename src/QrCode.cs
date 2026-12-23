using System.Text;

namespace Jellyfin.Plugin.HolyArrsRequests;

/// <summary>A small QR code maker (text as bytes, medium error correction, up to 213 bytes), so no outside service sees the codes.</summary>
internal static class QrCode
{
    private static readonly int[] EccPerBlock = { 0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26 };
    private static readonly int[] Blocks = { 0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5 };

    /// <summary>The code as an SVG path in a square of the returned size (quiet zone included), or null when the text is too long.</summary>
    internal static (string Path, int Size)? Svg(string text)
    {
        if (Make(Encoding.UTF8.GetBytes(text)) is not { } m)
        {
            return null;
        }

        var n = m.GetLength(0);
        var sb = new StringBuilder();
        for (var y = 0; y < n; y++)
        {
            for (var x = 0; x < n; x++)
            {
                if (!m[y, x])
                {
                    continue;
                }

                var from = x;
                while (x + 1 < n && m[y, x + 1])
                {
                    x++;
                }

                sb.Append('M').Append(from + 4).Append(' ').Append(y + 4).Append('h').Append(x - from + 1).Append("v1h-").Append(x - from + 1).Append('z');
            }
        }

        return (sb.ToString(), n + 8);
    }

    internal static bool[,]? Make(byte[] data)
    {
        var version = 1;
        while (version <= 10 && (DataCodewords(version) * 8) < 4 + (version < 10 ? 8 : 16) + (data.Length * 8))
        {
            version++;
        }

        if (version > 10)
        {
            return null;
        }

        var bits = new List<bool>();
        void Put(int value, int count)
        {
            for (var i = count - 1; i >= 0; i--)
            {
                bits.Add(((value >> i) & 1) != 0);
            }
        }

        Put(4, 4);
        Put(data.Length, version < 10 ? 8 : 16);
        foreach (var b in data)
        {
            Put(b, 8);
        }

        var capacity = DataCodewords(version) * 8;
        Put(0, Math.Min(4, capacity - bits.Count));
        Put(0, (8 - (bits.Count % 8)) % 8);
        for (var pad = 0xEC; bits.Count < capacity; pad ^= 0xEC ^ 0x11)
        {
            Put(pad, 8);
        }

        var words = new byte[bits.Count / 8];
        for (var i = 0; i < bits.Count; i++)
        {
            words[i / 8] |= (byte)((bits[i] ? 1 : 0) << (7 - (i % 8)));
        }

        var all = Interleave(words, version);
        bool[,]? best = null;
        var bestScore = int.MaxValue;
        for (var mask = 0; mask < 8; mask++)
        {
            var m = Draw(all, version, mask);
            var score = Penalty(m);
            if (score < bestScore)
            {
                best = m;
                bestScore = score;
            }
        }

        return best;
    }

    private static int RawModules(int v)
    {
        var result = (((16 * v) + 128) * v) + 64;
        if (v >= 2)
        {
            var align = (v / 7) + 2;
            result -= (((25 * align) - 10) * align) - 55;
            if (v >= 7)
            {
                result -= 36;
            }
        }

        return result;
    }

    private static int DataCodewords(int v) => (RawModules(v) / 8) - (EccPerBlock[v] * Blocks[v]);

    private static byte[] Interleave(byte[] data, int v)
    {
        var raw = RawModules(v) / 8;
        var ecc = EccPerBlock[v];
        var count = Blocks[v];
        var shortBlocks = count - (raw % count);
        var shortData = (raw / count) - ecc;
        var divisor = Divisor(ecc);
        var parts = new List<(byte[] Data, byte[] Ecc)>();
        for (int i = 0, at = 0; i < count; i++)
        {
            var len = shortData + (i < shortBlocks ? 0 : 1);
            var d = data[at..(at + len)];
            at += len;
            parts.Add((d, Remainder(d, divisor)));
        }

        var result = new List<byte>(raw);
        for (var i = 0; i <= shortData; i++)
        {
            result.AddRange(parts.Where(p => i < p.Data.Length).Select(p => p.Data[i]));
        }

        for (var i = 0; i < ecc; i++)
        {
            result.AddRange(parts.Select(p => p.Ecc[i]));
        }

        return result.ToArray();
    }

    private static byte Multiply(int x, int y)
    {
        var z = 0;
        for (var i = 7; i >= 0; i--)
        {
            z = (z << 1) ^ ((z >> 7) * 0x11D);
            z ^= ((y >> i) & 1) * x;
        }

        return (byte)z;
    }

    private static byte[] Divisor(int degree)
    {
        var result = new byte[degree];
        result[degree - 1] = 1;
        var root = 1;
        for (var i = 0; i < degree; i++)
        {
            for (var j = 0; j < degree; j++)
            {
                result[j] = Multiply(result[j], root);
                if (j + 1 < degree)
                {
                    result[j] ^= result[j + 1];
                }
            }

            root = Multiply(root, 2);
        }

        return result;
    }

    private static byte[] Remainder(byte[] data, byte[] divisor)
    {
        var result = new byte[divisor.Length];
        foreach (var b in data)
        {
            var factor = b ^ result[0];
            Array.Copy(result, 1, result, 0, result.Length - 1);
            result[^1] = 0;
            for (var i = 0; i < result.Length; i++)
            {
                result[i] ^= Multiply(divisor[i], factor);
            }
        }

        return result;
    }

    private static bool[,] Draw(byte[] words, int v, int mask)
    {
        var n = (v * 4) + 17;
        var m = new bool[n, n];
        var fixedPart = new bool[n, n];
        void Set(int x, int y, bool dark)
        {
            m[y, x] = dark;
            fixedPart[y, x] = true;
        }

        for (var i = 0; i < n; i++)
        {
            Set(6, i, i % 2 == 0);
            Set(i, 6, i % 2 == 0);
        }

        foreach (var (cx, cy) in new[] { (3, 3), (n - 4, 3), (3, n - 4) })
        {
            for (var dy = -4; dy <= 4; dy++)
            {
                for (var dx = -4; dx <= 4; dx++)
                {
                    int x = cx + dx, y = cy + dy, d = Math.Max(Math.Abs(dx), Math.Abs(dy));
                    if (x >= 0 && x < n && y >= 0 && y < n)
                    {
                        Set(x, y, d != 2 && d != 4);
                    }
                }
            }
        }

        if (v >= 2)
        {
            var count = (v / 7) + 2;
            var step = ((v * 4) + (count * 2) + 1) / ((count * 2) - 2) * 2;
            var at = new int[count];
            at[0] = 6;
            for (int i = count - 1, p = n - 7; i >= 1; i--, p -= step)
            {
                at[i] = p;
            }

            for (var i = 0; i < count; i++)
            {
                for (var j = 0; j < count; j++)
                {
                    if ((i == 0 && j == 0) || (i == 0 && j == count - 1) || (i == count - 1 && j == 0))
                    {
                        continue;
                    }

                    for (var dy = -2; dy <= 2; dy++)
                    {
                        for (var dx = -2; dx <= 2; dx++)
                        {
                            Set(at[i] + dx, at[j] + dy, Math.Max(Math.Abs(dx), Math.Abs(dy)) != 1);
                        }
                    }
                }
            }
        }

        // Format: medium error correction (00) and the mask.
        var rem = mask;
        for (var i = 0; i < 10; i++)
        {
            rem = (rem << 1) ^ ((rem >> 9) * 0x537);
        }

        var format = ((mask << 10) | rem) ^ 0x5412;
        bool F(int i) => ((format >> i) & 1) != 0;
        for (var i = 0; i <= 5; i++)
        {
            Set(8, i, F(i));
        }

        Set(8, 7, F(6));
        Set(8, 8, F(7));
        Set(7, 8, F(8));
        for (var i = 9; i < 15; i++)
        {
            Set(14 - i, 8, F(i));
        }

        for (var i = 0; i < 8; i++)
        {
            Set(n - 1 - i, 8, F(i));
        }

        for (var i = 8; i < 15; i++)
        {
            Set(8, n - 15 + i, F(i));
        }

        Set(8, n - 8, true);

        if (v >= 7)
        {
            var r = v;
            for (var i = 0; i < 12; i++)
            {
                r = (r << 1) ^ ((r >> 11) * 0x1F25);
            }

            var info = (v << 12) | r;
            for (var i = 0; i < 18; i++)
            {
                var dark = ((info >> i) & 1) != 0;
                Set(n - 11 + (i % 3), i / 3, dark);
                Set(i / 3, n - 11 + (i % 3), dark);
            }
        }

        var k = 0;
        for (var right = n - 1; right >= 1; right -= 2)
        {
            if (right == 6)
            {
                right = 5;
            }

            for (var vert = 0; vert < n; vert++)
            {
                for (var j = 0; j < 2; j++)
                {
                    var x = right - j;
                    var y = ((right + 1) & 2) == 0 ? n - 1 - vert : vert;
                    if (fixedPart[y, x])
                    {
                        continue;
                    }

                    var dark = k < words.Length * 8 && ((words[k / 8] >> (7 - (k % 8))) & 1) != 0;
                    k++;
                    m[y, x] = dark ^ mask switch
                    {
                        0 => (x + y) % 2 == 0,
                        1 => y % 2 == 0,
                        2 => x % 3 == 0,
                        3 => (x + y) % 3 == 0,
                        4 => ((x / 3) + (y / 2)) % 2 == 0,
                        5 => (x * y % 2) + (x * y % 3) == 0,
                        6 => ((x * y % 2) + (x * y % 3)) % 2 == 0,
                        _ => (((x + y) % 2) + (x * y % 3)) % 2 == 0
                    };
                }
            }
        }

        return m;
    }

    // Long runs, blocks of one colour and an uneven balance are harder to scan.
    private static int Penalty(bool[,] m)
    {
        int n = m.GetLength(0), score = 0, darkCount = 0;
        for (var a = 0; a < n; a++)
        {
            int runX = 1, runY = 1;
            for (var b = 0; b < n; b++)
            {
                darkCount += m[a, b] ? 1 : 0;
                if (b > 0)
                {
                    runX = m[a, b] == m[a, b - 1] ? runX + 1 : 1;
                    runY = m[b, a] == m[b - 1, a] ? runY + 1 : 1;
                    score += (runX == 5 ? 3 : runX > 5 ? 1 : 0) + (runY == 5 ? 3 : runY > 5 ? 1 : 0);
                }

                if (a > 0 && b > 0 && m[a, b] == m[a - 1, b] && m[a, b] == m[a, b - 1] && m[a, b] == m[a - 1, b - 1])
                {
                    score += 3;
                }
            }
        }

        return score + (Math.Abs((darkCount * 20) - (n * n * 10)) / (n * n) * 10);
    }
}
