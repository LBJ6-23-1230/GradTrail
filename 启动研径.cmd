@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
title GradTrail
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" 2>nul
if errorlevel 1 (
 echo 请先安装 Node.js 24 或更高版本，再重新打开。
 goto fail
)
if exist "node_modules\.bin\vite.cmd" if exist "node_modules\pdfjs-dist\package.json" goto build
if not exist "package-lock.json" goto start
echo 正在安装依赖，首次运行需要联网。
call npm.cmd ci --include=dev --no-audit --no-fund
if errorlevel 1 goto fail
:build
echo 正在准备研径。
call npm.cmd run build
if errorlevel 1 goto fail
:start
echo 请保留此窗口。按 Ctrl+C 结束学习。
node server\index.ts --open
if errorlevel 1 goto fail
popd
exit /b 0
:fail
echo 启动失败，请检查上方提示。
pause
popd
exit /b 1
