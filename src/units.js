export const ARENA = Object.freeze({ width: 120, depth: 72, halfWidth: 60, halfDepth: 36, midlineBuffer: 1.0, edgePadding: 1.4, maxUnits: 420 });
export const TEAM_COLORS = Object.freeze({ blue: 0x2563eb, red: 0xdc2626 });
export const DEFAULT_BUDGET = 1800;

const unit = (
  id, name, shortName, cost, hp, damage, attackSpeed, range, moveSpeed,
  mass, radius, armor, armorPierce, aoeRadius, friendlyFire,
  slowMultiplier, slowDuration, cleaveDot, knockback, launchSpeed,
  isRanged, implemented, role, roleColor, summary, extras = {}
) => Object.freeze({
  id, name, shortName, cost, hp, damage, attackSpeed, range, moveSpeed,
  mass, radius, armor, armorPierce, aoeRadius, friendlyFire,
  slowMultiplier, slowDuration, cleaveDot, knockback, launchSpeed,
  isRanged, implemented, role, roleColor, summary,
  isHuman: false,
  soldierRole: null,
  ...extras
});

export const UNITS = Object.freeze({
  ant: unit(
    "ant", "Kiến Lính", "Kiến Lính", 20, 45, 8, 1.5, 1.2, 4.6,
    1.0, 0.45, 0.05, 0, 0, false, 1, 0, 0, 1.2, 0, false, true,
    "Bầy đàn", "#b45309",
    "Đánh theo bầy bọc sườn; đứng gần đồng đội tăng tốc cắn và kẹp chậm mồi."
  ),
  cockroach: unit(
    "cockroach", "Gián", "Gián", 35, 80, 7, 1.3, 1.2, 6.2,
    1.2, 0.55, 0.22, 0, 0, false, 1, 0, 0, 1.5, 0, false, true,
    "Né đòn", "#78350f",
    "Chạy lắt léo siêu nhanh, cảm biến gió cerci né 65% sát thương và trượt ngang."
  ),
  acid_ant: unit(
    "acid_ant", "Kiến Axit", "Kiến Axit", 50, 38, 10, 0.85, 8.5, 3.8,
    1.0, 0.5, 0, 0.5, 0, false, 1, 0, 0, 1.2, 0, true, true,
    "Tầm xa", "#16a34a",
    "Phun axit formic xuyên 50% giáp, gây ăn mòn theo thời gian và bắn được loài bay."
  ),
  bee: unit(
    "bee", "Ong Mật", "Ong", 65, 45, 34, 1.2, 1.5, 6.8,
    0.9, 0.55, 0, 0.4, 0, false, 1, 0, 0, 3.0, 0, false, true,
    "Bay · Cảm tử", "#d97706",
    "Bay trên cao miễn cận chiến; bổ nhào cắm ngòi cực đau rồi báo động tăng sức cả đàn."
  ),
  spider: unit(
    "spider", "Nhện Cửa Bẫy", "Nhện", 75, 95, 18, 0.9, 1.6, 4.2,
    1.8, 0.7, 0.08, 0, 0, false, 0.35, 2.4, 0, 2.0, 0, false, true,
    "Khống chế", "#7c3aed",
    "Phun tơ từ đuôi trói mục tiêu (kéo rơi loài bay!), sau đó nhảy vồ cắn độc làm tê liệt."
  ),
  butterfly: unit(
    "butterfly", "Bướm Gió", "Bướm", 85, 75, 5, 0.72, 6.2, 5.2,
    0.9, 0.72, 0, 0, 2.8, false, 0.45, 3.2, 0, 2.5, 0, true, true,
    "Bay · Quạt gió", "#0284c7",
    "Bay cao vỗ cánh quạt gió lốc phấn hình quạt làm chậm 55%, đẩy lùi nhẹ và làm mù mục tiêu."
  ),
  grasshopper: unit(
    "grasshopper", "Châu Chấu", "Châu Chấu", 110, 135, 28, 0.95, 1.9, 5.0,
    2.4, 0.72, 0.06, 0.1, 0, false, 1, 0, 0, 4.0, 0, false, true,
    "Chống không", "#65a30d",
    "Bật nhảy bung cánh đập rớt loài bay; đạp chân sau có gai văng xa theo cân nặng (trừ Bọ Hung)."
  ),
  mantis: unit(
    "mantis", "Bọ Ngựa", "Bọ Ngựa", 140, 165, 46, 1.2, 2.6, 5.8,
    3.0, 0.75, 0, 0, 0, false, 1, 0, 0, 1.2, 0, false, true,
    "Sát thủ", "#15803d",
    "Chém liềm cực sâu (+35% sát thương lên con nhỏ); dưới 55% HP bung càng dọa đẩy lùi."
  ),
  bombardier: unit(
    "bombardier", "Bọ Pháo", "Bọ Pháo", 180, 125, 44, 0.42, 7.0, 3.6,
    4.0, 0.8, 0.15, 0, 2.8, false, 1, 0, 0, 14, 6.0, true, true,
    "Pháo hóa học", "#ea580c",
    "Xoay chóp bụng phun hơi hóa chất 100°C nổ lan diện rộng, thiêu đốt và đánh được loài bay."
  ),
  stag_beetle: unit(
    "stag_beetle", "Bọ Kẹp Kìm", "Bọ Kẹp", 220, 430, 46, 0.68, 1.9, 3.6,
    9.5, 1.05, 0.38, 0.25, 0, false, 1, 0, 0, 4.5, 0, false, true,
    "Đấu sĩ 1v1", "#991b1b",
    "Giáp dày phá giáp; dùng càng chữ C kẹp nhấc đối thủ rồi quật lật úp xuống sàn."
  ),
  centipede: unit(
    "centipede", "Rết Khổng Lồ", "Rết", 250, 320, 24, 1.55, 1.7, 6.0,
    4.5, 0.95, 0.1, 0.15, 0, false, 0.55, 1.2, 0, 3.0, 0, false, true,
    "Quấn độc", "#9a3412",
    "Trườn nhanh 22 đốt, quấn xoắn như trăn siết nghẹt + tiêm độc; dưới 40% HP rụng chân thoát thân."
  ),
  rhino: unit(
    "rhino", "Bọ Hung", "Bọ Hung", 350, 880, 62, 0.52, 2.3, 3.2,
    16.0, 1.35, 0.55, 0, 0, false, 1, 0, 0.25, 22, 12.5, false, true,
    "Siêu Tank", "#713f12",
    "Giáp trước siêu cứng, bất động trước cú đạp; ủi hất tung văng xa lật ngửa (húc 2 lần lộn lại!)."
  ),
  // === TINY TOY SOLDIERS (4 Tactical Squad Roles!) ===
  soldier_scout: unit(
    "soldier_scout", "Lính Trinh Sát", "Trinh Sát", 75, 108, 6.0, 2.85, 22.5, 6.2,
    1.4, 0.48, 0.08, 0.42, 0, false, 1, 0, 0, 1.1, 0, true, true,
    "Trinh sát · MK12", "#0ea5e9",
    "DMR MK12 tầm xa (24 viên/băng) bắn nhanh, tầm nhìn siêu xa 56m; phát hiện sớm & đánh dấu +22% DMG.",
    { isHuman: true, soldierRole: "scout" }
  ),
  soldier_rifle: unit(
    "soldier_rifle", "Lính Cơ Động", "Cơ Động", 85, 132, 9.2, 2.25, 18.5, 5.6,
    1.6, 0.5, 0.14, 0.32, 0, false, 1, 0, 0, 1.3, 0, true, true,
    "Cơ động · M4A1", "#2563eb",
    "M4A1/MK18 (36 viên/băng) bắn loạt 4 viên cực nhanh tầm 18.5m; tầm nhìn 42m, nấp đá & ném lựu đạn.",
    { isHuman: true, soldierRole: "rifle" }
  ),
  soldier_support: unit(
    "soldier_support", "Lính Yểm Trợ", "Yểm Trợ", 125, 168, 10.8, 2.2, 20.5, 4.3,
    2.4, 0.56, 0.24, 0.46, 0, false, 0.72, 1.9, 0, 1.8, 0, true, true,
    "Yểm trợ · M249", "#ea580c",
    "Trung liên M249 SAW (66 viên/hộp) xả loạt 6 viên liên thanh tầm 20.5m áp chế bọ; bung chân chống yểm trợ.",
    { isHuman: true, soldierRole: "support" }
  ),
  soldier_medic: unit(
    "soldier_medic", "Quân Y Chiến Trường", "Quân Y", 105, 130, 5.0, 2.35, 13.5, 5.6,
    1.5, 0.5, 0.12, 0.2, 0, false, 1, 0, 0, 0.9, 0, true, true,
    "Quân Y · MP7 & TCCC", "#10b981",
    "Tiểu liên gọn MP7 (40 viên/băng) xả loạt 5 viên cực nhanh tầm 13.5m tự vệ; áp sát quỳ garô & nẹp xương TCCC.",
    { isHuman: true, soldierRole: "medic" }
  )
});

export const SOLDIER_IDS = Object.freeze(["soldier_scout", "soldier_rifle", "soldier_support", "soldier_medic"]);

export const BATTLE_PRESETS = Object.freeze([
  {
    id: "showcase12",
    label: "12 Loài Hỗn Chiến",
    budget: 2600,
    units: [
      // Blue side (left — grand 88x52 formation charging across hills & deep lakes!)
      { id: "ant", team: "blue", x: -15.5, z: -6.2 },
      { id: "ant", team: "blue", x: -15.5, z: -3.2 },
      { id: "cockroach", team: "blue", x: -15.0, z: 3.8 },
      { id: "acid_ant", team: "blue", x: -24.5, z: -8.5 },
      { id: "spider", team: "blue", x: -18.5, z: 1.2 },
      { id: "butterfly", team: "blue", x: -22.0, z: 8.5 },
      { id: "grasshopper", team: "blue", x: -14.0, z: 1.8 },
      { id: "stag_beetle", team: "blue", x: -12.5, z: -9.5 },
      { id: "centipede", team: "blue", x: -14.5, z: -11.8 },
      { id: "rhino", team: "blue", x: -13.0, z: -6.8 },
      // Red side (right)
      { id: "bee", team: "red", x: 21.0, z: -8.5 },
      { id: "bee", team: "red", x: 21.0, z: -4.5 },
      { id: "mantis", team: "red", x: 14.5, z: -9.2 },
      { id: "bombardier", team: "red", x: 24.5, z: 4.0 },
      { id: "grasshopper", team: "red", x: 14.5, z: 2.2 },
      { id: "rhino", team: "red", x: 13.0, z: -7.0 },
      { id: "stag_beetle", team: "red", x: 13.2, z: -11.4 },
      { id: "ant", team: "red", x: 15.5, z: 3.2 },
      { id: "cockroach", team: "red", x: 16.5, z: -5.2 }
    ]
  },
  {
    id: "antiair",
    label: "Không Chiến",
    budget: 1800,
    units: [
      { id: "grasshopper", team: "blue", x: -14.5, z: -6.5 },
      { id: "grasshopper", team: "blue", x: -14.5, z: -0.8 },
      { id: "grasshopper", team: "blue", x: -14.5, z: 5.5 },
      { id: "spider", team: "blue", x: -20.5, z: -3.8 },
      { id: "spider", team: "blue", x: -20.5, z: 3.4 },
      { id: "acid_ant", team: "blue", x: -25.0, z: -0.8 },
      { id: "bee", team: "red", x: 15.5, z: -7.2 },
      { id: "bee", team: "red", x: 20.0, z: -2.8 },
      { id: "bee", team: "red", x: 20.0, z: 2.8 },
      { id: "bee", team: "red", x: 24.5, z: 7.5 },
      { id: "butterfly", team: "red", x: 16.5, z: -4.2 },
      { id: "butterfly", team: "red", x: 16.5, z: 4.2 },
      { id: "bombardier", team: "red", x: 24.5, z: 0.4 }
    ]
  },
  {
    id: "titans",
    label: "Thủy Chiến Khổng Lồ",
    budget: 1800,
    units: [
      { id: "stag_beetle", team: "blue", x: -12.5, z: -11.2 },
      { id: "stag_beetle", team: "blue", x: -12.5, z: -7.2 },
      { id: "centipede", team: "blue", x: -14.8, z: -9.2 },
      { id: "mantis", team: "blue", x: -14.5, z: -4.2 },
      { id: "rhino", team: "blue", x: -15.0, z: 1.5 },
      { id: "rhino", team: "red", x: 12.8, z: -10.4 },
      { id: "rhino", team: "red", x: 12.8, z: -6.8 },
      { id: "stag_beetle", team: "red", x: 14.5, z: -1.5 },
      { id: "grasshopper", team: "red", x: 16.5, z: 2.5 }
    ]
  },
  {
    id: "swarm",
    label: "Bầy Kiến vs Trùm",
    budget: 1600,
    units: [
      { id: "ant", team: "blue", x: -13.5, z: -8.2 },
      { id: "ant", team: "blue", x: -13.5, z: -5.8 },
      { id: "ant", team: "blue", x: -13.5, z: -3.4 },
      { id: "ant", team: "blue", x: -13.5, z: -1.0 },
      { id: "ant", team: "blue", x: -13.5, z: 1.8 },
      { id: "ant", team: "blue", x: -13.5, z: 4.2 },
      { id: "ant", team: "blue", x: -16.5, z: -7.0 },
      { id: "ant", team: "blue", x: -16.5, z: -4.5 },
      { id: "ant", team: "blue", x: -16.5, z: -2.0 },
      { id: "ant", team: "blue", x: -16.5, z: 0.5 },
      { id: "ant", team: "blue", x: -16.5, z: 3.0 },
      { id: "acid_ant", team: "blue", x: -23.0, z: -4.5 },
      { id: "acid_ant", team: "blue", x: -23.0, z: 0 },
      { id: "acid_ant", team: "blue", x: -23.0, z: 4.5 },
      { id: "grasshopper", team: "blue", x: -19.5, z: -9.5 },
      { id: "grasshopper", team: "blue", x: -19.5, z: 5.5 },
      { id: "rhino", team: "red", x: 13.5, z: -2.5 },
      { id: "rhino", team: "red", x: 13.5, z: -8.8 },
      { id: "bombardier", team: "red", x: 22.0, z: -5.2 },
      { id: "bombardier", team: "red", x: 22.0, z: 3.8 }
    ]
  },
  {
    id: "squad_vs_rhino",
    label: "Tiểu Đội vs Bọ Hung",
    budget: 1200,
    units: [
      // 4-man Tactical Toy Soldier Squad (Trinh Sát + Cơ Động + Yểm Trợ + Hỗ Trợ) vs 1 Giant Rhino Beetle!
      { id: "soldier_scout", team: "blue", x: -13.5, z: -1.8 },
      { id: "soldier_rifle", team: "blue", x: -16.2, z: 2.2 },
      { id: "soldier_support", team: "blue", x: -18.5, z: -3.6 },
      { id: "soldier_medic", team: "blue", x: -19.2, z: 0.4 },
      // Giant Backyard Boss
      { id: "rhino", team: "red", x: 11.5, z: -0.5 }
    ]
  },
  {
    id: "platoon_vs_swarm",
    label: "Đại Đội vs Bầy Bọ",
    budget: 2000,
    units: [
      { id: "soldier_scout", team: "blue", x: -13.0, z: -7.5 },
      { id: "soldier_scout", team: "blue", x: -13.0, z: 6.5 },
      { id: "soldier_rifle", team: "blue", x: -16.0, z: -4.2 },
      { id: "soldier_rifle", team: "blue", x: -16.0, z: 0.5 },
      { id: "soldier_rifle", team: "blue", x: -16.0, z: 5.0 },
      { id: "soldier_rifle", team: "blue", x: -16.5, z: -8.2 },
      { id: "soldier_support", team: "blue", x: -20.5, z: -5.8 },
      { id: "soldier_support", team: "blue", x: -20.5, z: 3.8 },
      { id: "soldier_medic", team: "blue", x: -21.5, z: -2.0 },
      { id: "soldier_medic", team: "blue", x: -21.5, z: 2.6 },
      // Mixed Giant Insect Wave
      { id: "rhino", team: "red", x: 12.5, z: -1.0 },
      { id: "mantis", team: "red", x: 13.5, z: -7.5 },
      { id: "spider", team: "red", x: 14.5, z: 6.5 },
      { id: "grasshopper", team: "red", x: 15.5, z: 2.5 },
      { id: "ant", team: "red", x: 11.0, z: -4.5 },
      { id: "ant", team: "red", x: 11.0, z: 4.5 },
      { id: "ant", team: "red", x: 12.5, z: 8.2 },
      { id: "acid_ant", team: "red", x: 20.5, z: -3.5 }
    ]
  },
  {
    id: "river_ambush",
    label: "Phục Kích Hồ & Cỏ Voi",
    budget: 1800,
    units: [
      // Special Forces Squad positioned inside the deep central lake & flanking elephant-grass thickets!
      { id: "soldier_scout", team: "blue", x: -4.2, z: -12.8 },
      { id: "soldier_rifle", team: "blue", x: -7.5, z: -10.5 },
      { id: "soldier_support", team: "blue", x: -16.5, z: 3.5 },
      { id: "soldier_medic", team: "blue", x: -19.2, z: -4.2 },
      // Second fireteam in South-West lake & elephant grass
      { id: "soldier_rifle", team: "blue", x: -24.5, z: 14.2 },
      { id: "soldier_scout", team: "blue", x: -13.0, z: 18.0 },
      // Predatory insects stalking inside opposing elephant grass thickets & closing toward the riverbanks!
      { id: "mantis", team: "red", x: 16.5, z: -14.2 },
      { id: "mantis", team: "red", x: 14.5, z: 4.5 },
      { id: "spider", team: "red", x: 18.2, z: 11.2 },
      { id: "centipede", team: "red", x: 11.5, z: -9.8 },
      { id: "stag_beetle", team: "red", x: 22.0, z: -1.5 },
      { id: "ant", team: "red", x: 15.0, z: -6.5 },
      { id: "ant", team: "red", x: 16.5, z: -4.5 },
      { id: "ant", team: "red", x: 15.5, z: 7.2 },
      { id: "ant", team: "red", x: 17.0, z: 9.0 }
    ]
  }
]);
