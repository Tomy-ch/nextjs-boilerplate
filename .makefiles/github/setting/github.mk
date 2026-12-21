## GitHub へのログイン
.PHONY: gh-login ## ブラウザーで GitHub にログインする

gh-login:
	gh auth login --hostname github.com --web
