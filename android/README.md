# 哲思图谱 Android 22.0.0

这是第 22 版哲思图谱的 Android 阅读器。Android 打包不会改动 `dist`。包名为 `dev.wangzhanpeng.philosophyatlas`，版本号为 `22000`，支持 Android 8.0 及以上系统。建议使用最新可用的 Android 系统 WebView 或 Chrome。

## 安装和使用

- 在 Android 手机上打开 `PhilosophyAtlas-v22.0.0.apk`，按系统提示安装。首次安装前请核对文件的 SHA-256。若临时允许浏览器安装未知来源的应用，安装完成后可关闭该权限。
- 安装包包含 235 位思想家、1,300 条观点、424 条书目，以及 145,574 段文本、6,586 个来源的检索索引和许可范围内的摘录。点外部原文链接会交给系统浏览器打开。
- “文本分析”可逐句查看支持与质疑理由。打开“全文总览”可导出报告。收藏、笔记和进度保存在当前应用内。卸载前请从“我的学习”导出备份。
- 点页首「A 文」调整主题、字号和行距。进入具体书目、课文或观点后可沉浸阅读，选中文字可查词或写批注。「下次从上次读到的地方继续」默认关闭，只记录本机最后一个阅读位置。批注在点击保存后加入学习备份，阅读设置与最近位置不随备份迁移。
- 从「探索」进入概念图谱或模拟圆桌，从「阅读」进入人物研读。圆桌发言是带出处的教学模拟，联网模拟需另行确认。思想画像只在同意后于本机生成。
- 将网页版记录迁移到应用时，先在原来的浏览器打开“我的学习”，选择“导出学习备份”，然后在手机应用的同一位置选择“导入备份”，找到对应的 JSON 文件。
- 快速检索可直接离线使用。可选的多语原句检索需在“语料检索”中选择约 138 MB 的 `model_q4.onnx_data` 文件。可使用已有的多语离线包或通过系统浏览器下载该文件。退出后需重新选择。模型及其改编资产仅供非商业用途。详细来源与许可见上一级 README 和应用页面底部。
- 应用声明网络权限以支持用户主动启用的 AI 和账号服务，无需存储读写权限。联网接口必须为 HTTPS，并允许来源 `https://appassets.androidplatform.net`。阅读页面和二进制索引均从 APK 读取。系统文件选择器负责备份、导入、模型选择和报告保存。

## 从源码构建

在项目根目录操作。使用 Bash、JDK 17 或 21、Node.js 24、Python 3、Android SDK Platform 35 和 Build Tools 35.0.0。将 `ANDROID_HOME` 指向 Android SDK 目录。自定义 SDK 布局可单独指定 `ATLAS_BUILD_TOOLS` 和 `ATLAS_ANDROID_JAR`。源码压缩包包含构建所需的 `dist` 文件。如修改网页，请先运行 `npm ci && npm run build`。

签名目录必须位于仓库外，包含 PKCS12 文件 `atlas-release.p12` 和单行口令文件 `atlas.pass`，别名为 `atlas-release`。升级已安装应用需要沿用原签名并增加 `AndroidManifest.xml` 中的 versionCode。源码包不含私钥。自行创建的密钥只能用于另一个签名系列，卸载旧版前需备份学习记录。

```bash
export ATLAS_SIGNING_DIR="$HOME/.philosophy-atlas-signing"
# 仅创建全新的独立签名时运行这一段
(
  set -eu
  umask 077
  mkdir -p "$ATLAS_SIGNING_DIR"
  cd "$ATLAS_SIGNING_DIR"
  test ! -e atlas-release.p12 && test ! -e atlas.pass || exit 1
  openssl rand -hex 32 > atlas.pass
  keytool -genkeypair -storetype PKCS12 -keystore atlas-release.p12 \
    -alias atlas-release -keyalg RSA -keysize 3072 -validity 11000 \
    -dname "CN=Philosophy Atlas Android" -storepass:file atlas.pass
)
```

```bash
bash android/build.sh
npm ci
node android/test.mjs
# 另行验证本机多语模型
JINA_WEIGHTS=/path/to/model_q4.onnx_data node android/test.mjs
```

产物为 `android/build/PhilosophyAtlas-v22.0.0.apk`。构建脚本会运行 `apksigner verify` 和 `zipalign`。自动化测试依赖 `unzip`，使用 jsdom 读取签名包中的页面和二进制文件，模拟本地资源响应和导出消息端口。发布前可在真机上进一步核对系统文件选择器、返回手势、输入法与屏幕旋转。
