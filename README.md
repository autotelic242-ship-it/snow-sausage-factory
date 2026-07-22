# 雪原香肠工坊

《雪原香肠工坊》V26.3 窗口化低内存稳定版。

## 在线试玩

https://autotelic242-ship-it.github.io/snow-sausage-factory/

## 版本特点

- 桌面端窗口化显示，可切换小、中、大窗口
- 单 Canvas 稳定渲染，不启用 WebGL 后处理
- 紧凑素材包与资源 URL 去重，降低浏览器内存占用
- Canvas 异常保护和独立恢复面板
- 保留每日订单、工厂评级、赛季结算和二周目

## 本地运行

不能直接双击 `index.html`。请使用 HTTP 服务器：

```bash
python -m http.server 8080
```

然后打开 `http://127.0.0.1:8080/`。
