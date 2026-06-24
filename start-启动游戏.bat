@echo off
chcp 65001 >nul
title 骰子游戏服务器

echo.
echo ========================================
echo        骰子游戏 - 服务器启动
echo ========================================
echo.

if not exist "%~dp0node.exe" (
    echo [错误] 未找到 node.exe
    echo.
    echo 请下载 node.exe 放到本文件夹
    pause
    exit /b 1
)

echo [OK] 检测到 Node.js
echo.
echo 正在启动...
start "DiceServer" "%~dp0node.exe" "%~dp0server-auto.js"
timeout /t 2 /nobreak >nul

echo.
echo ========================================
echo            服务器已启动
echo ========================================
echo.
echo  教师端: http://localhost:3000
echo.

:: 获取IP并显示学生端地址
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4" ^| findstr /c:"10."') do (
    set STUDENT_IP=%%a
)
if not defined STUDENT_IP (
    for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4" ^| findstr /c:"192.168"') do (
        set STUDENT_IP=%%a
    )
)

if defined STUDENT_IP (
    echo  学生端: http://%STUDENT_IP%:3000/student-ipad.html
) else (
    echo  学生端: 请查看服务器窗口中的IP地址
)

echo.
echo ========================================
echo.

start "" "http://localhost:3000"

echo 按任意键关闭此窗口...
pause >nul
