# 🎲 Dice Game

Real-time dice experiment for K-12 math classrooms. Teachers view live bar charts on a big screen while students roll on iPads. Data syncs instantly via WebSocket. Zero dependencies, one-click launch.

## 📸 Demo

| Teacher Dashboard | Student iPad |
|:---:|:---:|
| ![teacher](https://github.com/user-attachments/assets/cdf87587-e238-48d9-9566-4eeb97814df7) | ![student](https://github.com/user-attachments/assets/d19a5188-0dd0-4f41-8967-43960f4a8ecc) |

## 🚀 Quick Start

Double-click `start-启动游戏.bat`.

| Role | Address |
|------|---------|
| Teacher | `http://localhost:3000` |
| Student | `http://[LAN-IP]:3000/student-ipad.html` |

## 📁 Structure

```
├── server-auto.js        # WebSocket server (core)
├── teacher-auto.html     # Teacher dashboard (big screen)
├── student-ipad.html     # Student terminal (iPad)
├── node.exe              # Bundled Node.js runtime
└── start-启动游戏.bat    # One-click launcher
```

## 🛠 Tech Stack

Node.js · Native WebSocket · Vanilla HTML5 / CSS3 / JS

## 📖 How It Works

1. **Teacher** opens the dashboard — sees 4 group panels with live bar charts.
2. **Students** join via iPad, select a group, then tap dice buttons to "roll".
3. All data syncs in real time across every connected device.
4. Teacher can reset all data with one click.
