<template>
    <footer>
        <div>
            <p>
                咨询热线 025-84207500-100
            </p>
            <p>
                <a href="http://beian.miit.gov.cn/">苏ICP备10211477号-3</a>@2018 江苏南大先腾信息产业股份有限公司 版权所有
            </p>
        </div>
    </footer>
</template>

<style scoped lang="less">
footer {
    background: #021208;
    color: #fff;
    font-size: 10px;
    padding: 0 5px;

    div {
        max-width: 1000px;
        margin: 0 auto;
        background: url("@/image/footer_logo.png") no-repeat left center / 150px;

        p {
            display: flex;
            justify-content: flex-end;
            align-items: center;

            a {
                color: #2d8cf0;
                border-right: 1px solid #fff;
                padding-right: 5px;
                margin-right: 5px;
            }
        }
    }
}
</style>