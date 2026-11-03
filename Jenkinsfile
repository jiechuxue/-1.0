// 优品商城四端构建流水线
// 仓库根目录下有 4 个独立子项目，各自持有 package.json，必须分别进入子目录构建。
pipeline {
    agent any

    options {
        timestamps()
        buildDiscarder(logRotator(numToKeepStr: '10', artifactNumToKeepStr: '10'))
        disableConcurrentBuilds()
        timeout(time: 40, unit: 'MINUTES')
    }

    environment {
        // 三端 Vite 构建 + Nest 编译，默认堆内存偶发不够
        NODE_OPTIONS = '--max-old-space-size=4096'
        // 国内节点直连 npmjs 很慢，走 npmmirror
        npm_config_registry = 'https://registry.npmmirror.com'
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
    }

    post {
        success {
            echo '四端构建全部通过。'
        }
        failure {
            echo '构建失败：请查看上方日志中标有 ERROR 的段落。'
        }
    }
}
