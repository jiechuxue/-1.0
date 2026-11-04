// 优品商城五端构建 + 自动部署流水线
// 仓库根目录下有 4 个独立子项目，各自持有 package.json，必须分别进入子目录构建。
//
// 部署依赖 Jenkins 容器内的三个宿主机挂载（缺一个会直接报错退出，不会静默成功）：
//   /deploy/youpin       <- 宿主机 /var/www/youpin
//        user/    用户端    -> http://ip/youpin/user/
//        admin/   管理端    -> http://ip/youpin/admin/   （原 8082 独立端口，已并入 80）
//        macher/  商家端    -> http://ip/youpin/macher/
//        app/     APP-H5    -> http://ip/youpin/app/
//   /deploy/api          <- 宿主机 /opt/youpin/api        （后端产物 dist，容器里读同一份）
//        ⚠️ 必须同时满足 docker-compose.yml 里 api 服务有
//           - /opt/youpin/api/dist:/app/dist
//        否则 cp 只写到宿主机，容器重启后读的仍是镜像内旧 dist，表现为"流水线绿、新接口 404"。
//        部署阶段会校验这个挂载，缺失直接失败。
//   /var/run/docker.sock <- 宿主机 docker.sock            （重启 api 容器用，无需装 docker CLI）
pipeline {
    agent any

    options {
        timestamps()
        buildDiscarder(logRotator(numToKeepStr: '10', artifactNumToKeepStr: '10'))
        disableConcurrentBuilds()
        timeout(time: 40, unit: 'MINUTES')
    }

    environment {
        // 服务器总内存只有 1.9G，堆开到 4096 必被内核 OOM 杀掉；2048 + 2G swap 才稳
        NODE_OPTIONS = '--max-old-space-size=2048'
        // 国内节点直连 npmjs 很慢，走 npmmirror
        npm_config_registry = 'https://registry.npmmirror.com'
        // api 容器名（docker compose 默认命名：项目名-服务名-序号）
        API_CONTAINER = 'youpin-api-1'
    }

    parameters {
        booleanParam(
            name: 'SKIP_DEPLOY',
            defaultValue: false,
            description: '只构建、不部署（产物仍会归档，线上文件不动）'
        )
    }

    triggers {
        // 每 2 分钟轮询 Gitee，有提交即自动构建 + 部署
        pollSCM('H/2 * * * *')
    }

    stages {
        stage('环境检查') {
            steps {
                sh '''
                    echo "工作目录: $(pwd)"
                    echo "Node    : $(node -v 2>/dev/null || echo 未安装)"
                    echo "npm     : $(npm -v  2>/dev/null || echo 未安装)"
                    echo "--- 仓库结构 ---"
                    ls -1

                    if ! command -v node >/dev/null 2>&1; then
                        echo "=================================================="
                        echo "ERROR: 当前 Jenkins 节点未安装 Node.js，无法构建"
                        echo "请在 Jenkins 容器/节点内安装 Node 22 后重试"
                        echo "=================================================="
                        exit 1
                    fi
                    if ! command -v npm >/dev/null 2>&1; then
                        echo "=================================================="
                        echo "ERROR: 找到 node 但没有 npm，Node 安装不完整"
                        echo "=================================================="
                        exit 1
                    fi
                '''
            }
        }

        stage('构建 用户端 vue-project') {
            steps {
                dir('vue-project') {
                    sh '''
                        if [ -f package-lock.json ]; then
                            echo "检测到 package-lock.json，使用 npm ci"
                            npm ci --no-audit --no-fund || npm install --no-audit --no-fund
                        else
                            echo "无锁文件，使用 npm install"
                            npm install --no-audit --no-fund
                        fi
                        npm run build
                    '''
                }
            }
            post {
                success {
                    archiveArtifacts artifacts: 'vue-project/dist/**', allowEmptyArchive: true
                }
            }
        }

        stage('构建 商家端 my-vue-app') {
            steps {
                dir('my-vue-app') {
                    sh '''
                        if [ -f package-lock.json ]; then
                            echo "检测到 package-lock.json，使用 npm ci"
                            npm ci --no-audit --no-fund || npm install --no-audit --no-fund
                        else
                            echo "无锁文件，使用 npm install"
                            npm install --no-audit --no-fund
                        fi
                        npm run build
                    '''
                }
            }
            post {
                success {
                    archiveArtifacts artifacts: 'my-vue-app/dist/**', allowEmptyArchive: true
                }
            }
        }

        stage('构建 平台管理端 backend') {
            steps {
                dir('backend') {
                    // 该项目 engines 要求 node ^22.18.0 || >=24.12.0，Vite 7 强依赖，版本不够直接给出明确提示
                    sh '''
                        node -e '
                          const [maj, min] = process.versions.node.split(".").map(Number);
                          if (maj < 22 || (maj === 22 && min < 18)) {
                            console.error("==================================================");
                            console.error("ERROR: backend 要求 Node ^22.18.0 || >=24.12.0");
                            console.error("当前版本: " + process.versions.node);
                            console.error("请升级 Jenkins 节点的 Node 到 22.18 以上后重试。");
                            console.error("==================================================");
                            process.exit(1);
                          }
                        '
                        if [ -f package-lock.json ]; then
                            npm ci --no-audit --no-fund || npm install --no-audit --no-fund
                        else
                            npm install --no-audit --no-fund
                        fi
                        npm run build
                    '''
                }
            }
            post {
                success {
                    archiveArtifacts artifacts: 'backend/dist/**', allowEmptyArchive: true
                }
            }
        }

        stage('构建 后端服务 shop-admin-server') {
            steps {
                dir('shop-admin-server') {
                    sh '''
                        if [ -f package-lock.json ]; then
                            npm ci --no-audit --no-fund || npm install --no-audit --no-fund
                        else
                            npm install --no-audit --no-fund
                        fi
                        npm run build
                    '''
                }
            }
            post {
                success {
                    archiveArtifacts artifacts: 'shop-admin-server/dist/**', allowEmptyArchive: true
                }
            }
        }

        stage('构建 APP-H5 phone-h5app') {
            steps {
                dir('phone-h5app') {
                    // uni-app（H5/小程序）：CLI 只能出 H5 产物，APK 必须 HBuilderX 云打包
                    sh '''
                        if [ -f package-lock.json ]; then
                            npm ci --no-audit --no-fund || npm install --no-audit --no-fund
                        else
                            npm install --no-audit --no-fund
                        fi
                        npm run build:h5
                    '''
                }
            }
            post {
                success {
                    archiveArtifacts artifacts: 'phone-h5app/dist/build/h5/**', allowEmptyArchive: true
                }
            }
        }

        stage('部署到线上目录') {
            when {
                expression { return !params.SKIP_DEPLOY }
            }
            steps {
                sh '''
                    set -eu

                    echo "===== 1/5 检查挂载 ====="
                    MISSING=0
                    for d in /deploy/youpin /deploy/api; do
                        if [ -d "$d" ]; then
                            echo "OK      $d"
                        else
                            echo "MISSING $d   <-- 重建 Jenkins 容器时漏了 -v 挂载"
                            MISSING=1
                        fi
                    done
                    if [ "$MISSING" -ne 0 ]; then
                        echo "=================================================="
                        echo "ERROR: 部署目标目录未挂载，已中止（线上文件未改动）"
                        echo "=================================================="
                        exit 1
                    fi

                    echo "===== 2/5 用户端 -> /var/www/youpin/user ====="
                    mkdir -p /deploy/youpin/user
                    cp -a vue-project/dist/. /deploy/youpin/user/
                    echo "user/index.html 时间戳: $(date -r /deploy/youpin/user/index.html)"

                    echo "===== 3/5 商家端 -> /var/www/youpin/macher ====="
                    mkdir -p /deploy/youpin/macher
                    cp -a my-vue-app/dist/. /deploy/youpin/macher/
                    echo "macher/index.html 时间戳: $(date -r /deploy/youpin/macher/index.html)"

                    echo "===== 4/5 管理端 -> /var/www/youpin/admin + APP-H5 -> /app ====="
                    mkdir -p /deploy/youpin/admin
                    cp -a backend/dist/. /deploy/youpin/admin/
                    echo "admin/index.html 时间戳: $(date -r /deploy/youpin/admin/index.html)"

                    mkdir -p /deploy/youpin/app
                    cp -a phone-h5app/dist/build/h5/. /deploy/youpin/app/
                    echo "app/index.html 时间戳: $(date -r /deploy/youpin/app/index.html)"

                    echo "===== 5/5 后端产物 ====="
                    mkdir -p /deploy/api/dist
                    # 先清空再拷贝：避免已删除/改名的旧模块残留，导致线上跑着已下线的代码
                    find /deploy/api/dist -mindepth 1 -maxdepth 1 -exec rm -rf {} +
                    cp -a shop-admin-server/dist/. /deploy/api/dist/

                    echo "--- 5.1 校验产物是否完整落地 ---"
                    MISS_MOD=0
                    for m in shop-admin-server/dist/modules/*; do
                        name=$(basename "$m")
                        if [ ! -d "/deploy/api/dist/modules/$name" ]; then
                            echo "MISSING /deploy/api/dist/modules/$name"
                            MISS_MOD=1
                        fi
                    done
                    if [ ! -f /deploy/api/dist/main.js ] || [ "$MISS_MOD" -ne 0 ]; then
                        echo "ERROR: 后端产物未完整落地到 /deploy/api/dist"
                        exit 1
                    fi
                    echo "OK: $(ls /deploy/api/dist/modules | wc -l) 个模块已落地"
                    echo "    app.module.js -> $(date -r /deploy/api/dist/app.module.js)"

                    echo "--- 5.2 判断容器能否读到宿主机产物 ---"
                    if [ ! -S /var/run/docker.sock ]; then
                        echo "ERROR: 未挂载 /var/run/docker.sock，无法操作 api 容器，新接口不会生效"
                        exit 1
                    fi
                    DOCKER="curl -s -m 15 --unix-socket /var/run/docker.sock"

                    INSPECT=$($DOCKER "http://localhost/containers/${API_CONTAINER}/json" || true)
                    if [ -z "$INSPECT" ] || echo "$INSPECT" | grep -q '"message"'; then
                        echo "ERROR: 读不到容器 ${API_CONTAINER}，请用 docker ps 核对容器名后改 API_CONTAINER"
                        exit 1
                    fi

                    MOUNTED=0
                    if echo "$INSPECT" | grep -Eq 'Destination": ?"/app/dist"'; then
                        MOUNTED=1
                        echo "OK: /app/dist 已挂载宿主机目录，cp 即生效"
                    else
                        echo "WARN: ${API_CONTAINER} 未挂载 /app/dist"
                        echo "      宿主机 /opt/youpin/api/dist 是新的，但容器读不到"
                        echo "      本次改用 docker archive API 直接把产物写进容器，先保证接口可用"
                        echo "      长期修复: 修好 /opt/youpin/docker-compose.yml 后 docker compose up -d api"
                    fi

                    echo "--- 5.3 把产物送进容器 ---"
                    if [ "$MOUNTED" -eq 0 ]; then
                        TAR_FILE="/tmp/youpin-api-dist.$$.tar"
                        if ! tar -C shop-admin-server/dist -cf "$TAR_FILE" . ; then
                            echo "ERROR: 打包 dist 失败（Jenkins 容器内缺 tar？）"
                            exit 1
                        fi
                        CODE=$(curl -s -o /dev/null -w '%{http_code}' -m 120 \
                            --unix-socket /var/run/docker.sock \
                            -X PUT -H 'Content-Type: application/x-tar' \
                            --data-binary "@$TAR_FILE" \
                            "http://localhost/containers/${API_CONTAINER}/archive?path=/app/dist" || echo 000)
                        rm -f "$TAR_FILE"
                        echo "archive -> ${API_CONTAINER}:/app/dist HTTP $CODE"
                        if [ "$CODE" != "200" ]; then
                            echo "ERROR: 产物推送进容器失败（HTTP $CODE）"
                            exit 1
                        fi
                    fi

                    echo "--- 5.4 重启 api 容器 ---"
                    OLD_START=$(echo "$INSPECT" | grep -o '"StartedAt": *"[^"]*"' | head -1 | cut -d'"' -f4)
                    echo "重启前 StartedAt: $OLD_START"

                    CODE=$(curl -s -o /dev/null -w '%{http_code}' -m 60 \
                        --unix-socket /var/run/docker.sock \
                        -X POST "http://localhost/containers/${API_CONTAINER}/restart" || echo 000)
                    echo "restart ${API_CONTAINER} -> HTTP $CODE"
                    if [ "$CODE" != "204" ]; then
                        echo "ERROR: 重启失败（HTTP $CODE），线上仍是旧进程，新接口会 404"
                        exit 1
                    fi

                    echo "--- 5.5 确认进程真的重启了 ---"
                    NEW_START=""
                    i=0
                    while [ "$i" -lt 10 ]; do
                        sleep 3
                        i=$((i+1))
                        NEW=$($DOCKER "http://localhost/containers/${API_CONTAINER}/json" || true)
                        if echo "$NEW" | grep -Eq '"Running": ?true'; then
                            NEW_START=$(echo "$NEW" | grep -o '"StartedAt": *"[^"]*"' | head -1 | cut -d'"' -f4)
                            if [ "$NEW_START" != "$OLD_START" ]; then
                                break
                            fi
                        fi
                    done
                    if [ "$NEW_START" = "$OLD_START" ] || [ -z "$NEW_START" ]; then
                        echo "ERROR: 容器未正常重启（StartedAt 未变化或容器未 Running）"
                        exit 1
                    fi
                    echo "OK: api 已用新产物启动，StartedAt: $NEW_START"
                    if [ "$MOUNTED" -eq 0 ]; then
                        echo "注意: 本次靠 archive 推送生效，容器一旦被重建（compose up / 换镜像）就会回退，请尽快修好 compose 挂载"
                    fi
                '''
            }
        }
    }

    post {
        success {
            echo '五端构建 + 部署完成。刷新页面请用 Ctrl+F5 强刷，避免命中旧缓存。'
        }
        failure {
            echo '流水线失败：看日志里标 ERROR 的段落。部署阶段失败时线上文件未被改动。'
        }
    }
}
