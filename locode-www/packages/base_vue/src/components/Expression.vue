<template>
    <div class="expression">
        <a-form-item-rest>
            <a-textarea id="textArea" v-model:value="value" allowClear :rows="4" />
        </a-form-item-rest>
        <div v-if="hasP" class="calc">
            <a-alert v-if="result !== undefined" :message="result" type="info" style="margin-right: 10px;" />
            <a-button class="blue" size="small" :loading="loading" @click="test">计算</a-button>
        </div>
        <div class="speedy">
            <div v-for="(v, i) in speedy" :key="i">
                <a-tag v-for="(k, j) in v" :key="j" @click="select(k)">{{ k }}</a-tag>
            </div>
        </div>
        <div class="method">
            <a-tabs v-model:activeKey="active">
                <a-tab-pane key="1" tab="函数" />
                <a-tab-pane v-if="hasP" key="2" tab="变量" />
            </a-tabs>
            <div v-if="active === '1'" class="func">
                <a-collapse accordion ghost v-model:activeKey="collapse">
                    <a-collapse-panel v-for="v in func" :key="v.key" :header="v.title">
                        <div v-for="k in v.children" :key="k.key" class="data" @mouseenter="view(k)"
                            @mouseleave="() => tips = {}" @click="select(tips.label, true)">{{ k.title }}
                        </div>
                    </a-collapse-panel>
                </a-collapse>
                <div class="view">
                    <b>{{ tips.label }}</b>
                    <p>{{ tips.info }}</p>
                </div>
            </div>
            <ul v-if="active === '2' && hasP" class="params">
                <li v-for="(v, i) in params" :key="i">
                    <span class="span" @click="select(v.key)">{{ v.name }}（{{ v.key }}）</span>
                    <a-form-item-rest>
                        <a-input v-model:value="v.value" size="small" placeholder="请输入" />
                    </a-form-item-rest>
                </li>
            </ul>
        </div>
    </div>
</template>

<script setup>
import { ref, computed, watch, nextTick } from 'vue'
import { ruleApi } from '@/api'

const props = defineProps({
    modelValue: { type: String, default: '', required: true },
    params: Array,
})
const emits = defineEmits(['update:modelValue'])
const value = ref(props.modelValue)
const result = ref(undefined)
const loading = ref(false)
const active = ref('1')
const collapse = ref([])
const tips = ref({})
const hasP = computed(() => props.params && props.params.length)
const test = async () => {
    loading.value = true
    const jsonString = {}
    props.params.forEach(v => jsonString[v.key] = v.value || '')
    const { code, data } = await ruleApi.calc({
        formula: value.value,
        jsonString,
    })
    if (code === 0) {
        result.value = `计算结果：${data ?? '暂无结果'}`
    }
    loading.value = false
}
const select = async (val, isFunc) => {
    isFunc && (val = `${val}()`)
    const textArea = document.getElementById('textArea')
    const start = textArea.selectionStart
    const end = textArea.selectionEnd
    value.value = value.value.substring(0, start) + val + value.value.substring(end, value.value.length)
    await nextTick()
    textArea.focus()
    textArea.selectionStart = start + val.length
    textArea.selectionEnd = end + val.length
}
const view = node => {
    const { key, title, label, info } = node
    tips.value = { key, title, label, info }
}

watch(() => value.value, val => {
    emits('update:modelValue', val)
})

const speedy = [['+', '-', '*', '/'], ['and', 'or', 'not'], [true, false], ['=', '<>', '<', '>', '<=', '>='], ['()', '[]']]
const func = [
    {
        title: '数值计算', key: '0-1',
        children: [
            { title: '求以10为底的对数（log）', label: 'log', info: '求以10为底的对数', key: '0-1-1' },
            { title: '求自然对数（in）', label: 'in', info: '求自然对数', key: '0-1-2' },
            { title: '求正弦（sin）', label: 'sin', key: '0-1-3', info: '求正弦' },
            { title: '求余弦（cos）', label: 'cos', key: '0-1-4', info: '求余弦' },
            { title: '求正切（tan）', label: 'tan', key: '0-1-5', info: '求正切' },
            { title: '求余切（ctan）', label: 'ctan', key: '0-1-6', info: '求余切' },
            { title: '求以e为底的指数（exp）', label: 'exp', key: '0-1-7', info: '求以e为底的指数' },
            { title: '求平方根（sprt）', label: 'sprt', key: '0-1-8', info: '求平方根' },
            { title: '四舍五入（round）', label: 'round', key: '0-1-9', info: '四舍五入' },
            { title: '求整数部分（integer）', label: 'integer', key: '0-1-10', info: '求整数部分 integer (12.34)=12 integer (-12.34)=-12' },
            { title: '求小数部分（frac）', label: 'frac', key: '0-1-11', info: '求小数部分 frac (12.34)=0.34 frac (-12.34)=.34' },
            { title: '求位值（byte）', label: 'byte', key: '0-1-12', info: '求位值 byte (4321.789,0)=1 byte (4321.789,-2) =8 byte ("4321.789",2)=3' },
            { title: '转换为数字（toNumber）', label: 'toNumber', key: '0-1-13', info: '转换为数字' }
        ]
    },
    {
        title: '字符串计算', key: '0-2',
        children: [
            { title: '字符串大写（upcase）', label: 'upcase', key: '0-2-1', info: '字符串大写' },
            { title: '字符串小写（lowcase）', label: 'lowcase', key: '0-2-2', info: '字符串小写' },
            { title: '求字符串子串（substr）', label: 'substr', key: '0-2-3', info: '求字符串子串 substr ("123456",2,3)="345"' },
            { title: '求字符串长度（strlen）', label: 'strlen', key: '0-2-4', info: '求字符串长度 strlen ("adffadsd")="8"' },
            { title: '左侧补充字符串（lpad）', label: 'lpad', key: '0-2-5', info: '左侧补充字符串' },
            { title: '右侧补充字符串（rpad）', label: 'rpad', key: '0-2-6', info: '右侧补充字符串' },
            { title: '求子串位置（find）', label: 'find', key: '0-2-7', info: '求子串位置 find ("123456","34")=2 find ("123456","35")=-1' },
            { title: '求子串个数（frequence）', label: 'frequence', key: '0-2-8', info: '求子串个数 find ("12345236","23")=2' },
            { title: '转大写数字（capital）', label: 'capital', key: '0-2-9', info: 'capital (123.45)="壹佰贰拾叁点肆伍" capital (123.45, true)="一二三.四五"' },
            { title: '连接字符串（strcat）', label: 'strcat', key: '0-2-10', info: '连接字符串 strcat ("12","34","56")="123456"' },
            { title: '匹配（match）', label: 'match', key: '0-2-11', info: '匹配*?为通配符 match ("a??d","abcd")=1' },
            { title: '正则表达式（regexMatch）', label: 'regexMatch', key: '0-2-12', info: '正则表达式 regexMatch("^1[3-9]\\\\d(9)$"，"139****0139"）= true' },
            { title: '正则表达式匹配部分（regexMatchValue）', label: 'regexMatchValue', key: '0-2-13', info: '正则表达式匹配部分 regexMatchValue("a\\\\S","abcdacda2ef") = ["ab", "ac", "a2"]' },
            { title: '转换为String（toString）', label: 'toString', key: '0-2-14', info: '转换为String' },
        ]
    },
    {
        title: '数组计算', key: '0-3',
        children: [
            { title: '判断参数是否为空（isEmpty）', label: 'isEmpty', key: '0-3-1', info: '判断参数是否为空 isempty("")=1' },
            { title: '判断参数是否不为空（isNotEmpty）', label: 'isNotEmpty', key: '0-3-2', info: '判断参数是否不为空 isnotempty("")=0' },
            { title: '求最大值（max）', label: 'max', key: '0-3-3', info: '求最大值 max (1,2,3,5,4) = 5' },
            { title: '求最小值（min）', label: 'min', key: '0-3-4', info: '求最小值 min (1,2,3,5,4) = 1' },
            { title: '求均值（ave）', label: 'ave', key: '0-3-5', info: '求均值 ave (1,2,3)=2' },
            { title: '计数（count）', label: 'count', key: '0-3-6', info: '计数 count(1,"2",3,"5",1,1,4) = 7' },
            { title: '计数非空参数（countNotNull）', label: 'countNotNull', key: '0-3-7', info: '计数 非空参数 countnotnull(1,,"2",,,,1,1,4) = 5' },
            { title: '计数空参数（countNull）', label: 'countNull', key: '0-3-8', info: '计数空参数 countnull(1,,"2",,,,1,1,4) = 4' },
            { title: '求和（sum）', label: 'sum', key: '0-3-9', info: '求和 sum (1,2,3,4,5) = 15' },
            { title: '求标准偏差（stddev）', label: 'stddev', key: '0-3-10', info: '求标准偏差' },
            { title: '求数组中的一个值（getAt）', label: 'getAt', key: '0-3-11', info: '求数组中的一个值 getat (0,"2","3")= "2" getat (0,2,3)= 2' },
            { title: '求去掉重复元素的集合（distinct）', label: 'distinct', key: '0-3-12', info: '返回新的去掉重复元素的集合（set）' },
        ]
    },
    {
        title: '日期计算', key: '0-4',
        children: [
            { title: '当前日期[包括时间]（currentDatetime）', label: 'currentDatetime', key: '0-4-1', info: '当前日期 包括时间' },
            { title: '当前日期（currentDate）', label: 'currentDate', key: '0-4-2', info: '当前日期 时间为0点' },
            { title: '当前时间戳（currentTimestamp）', label: 'currentTimestamp', key: '0-4-3', info: '当前时间戳' },
            { title: '取日期在月中的序号（day）', label: 'day', key: '0-4-4', info: '取日期在月中的序号，从1开始' },
            { title: '取日期的年份（year）', label: 'year', key: '0-4-5', info: '取日期的年份' },
            { title: '取日期的月份（month）', label: 'month', key: '0-4-6', info: '取日期的月份' },
            { title: '取日期在当年中的第几周（week）', label: 'week', key: '0-4-7', info: '取日期在当年中 第几周' },
            { title: '取日期的星期几（weekday）', label: 'weekday', key: '0-4-8', info: '取日期的星期几，周日为0，周一~六为1~6' },
            { title: '格式化日期（formatdate）', label: 'formatdate', key: '0-4-9', info: '格式化日期' },
            { title: '求两日期之间的天数[返回整数]（dayspan）', label: 'dayspan', key: '0-4-10', info: '求两日期之间的天数，返回整数，计算这个周期中的天数, 包括 beginTime，endTime' },
            { title: '求两日期之间的天数[返回浮点数]（datespan）', label: 'datespan', key: '0-4-11', info: '求两日期之间的天数，返回浮点数，计算这个周期中的天数, 不足一天用小数表示' },
            { title: '加天数（adddays）', label: 'adddays', key: '0-4-12', info: '加天数' },
            { title: '加月数（addmonths）', label: 'addmonths', key: '0-4-13', info: '加月数' },
            { title: '加年数（addyears）', label: 'addyears', key: '0-4-14', info: '加年数' },
            { title: '截断日期（truncdate）', label: 'truncdate', key: '0-4-15', info: '截断日期 第二个参数 Y ，M , D 分别返回一年、月的第一天 ，或者一日的零点' },
            { title: '求这个月的第一天（firstofmonth）', label: 'firstofmonth', key: '0-4-16', info: '求这个月的第一天' },
            { title: '转换为日期（toDate）', label: 'toDate', key: '0-4-17', info: '转换为日期' },
        ]
    },
    {
        title: '选择函数', key: '0-5',
        children: [
            { title: '条件判断（if）', label: 'if', key: '0-5-1', info: 'if (1,2,3)= 2 if (0,"2","3")= "3"' },
            { title: '条件匹配（case）', label: 'case', key: '0-5-2', info: '第一个参数是条件，后面匹配值成对出现，不成对的为默认值 case(1,2,3)= null，case(1, 2,3, 1,"5")= "5"，case(0, 1, "2","3")= "3"' },
            { title: '空值转换（nvl）', label: 'nvl', key: '0-5-3', info: '空值转换' },
        ]
    },
]
</script>

<style lang="less">
.expression .method {
    .ant-tabs-content-holder {
        overflow: auto;
    }

    .ant-collapse-header {
        padding: 0 10px;
    }
}
</style>
<style scoped lang="less">
.expression {
    flex: auto;
    display: flex;
    flex-direction: column;
    overflow: hidden;

    .calc {
        display: flex;
        margin-top: 5px;
        justify-content: flex-end;
        align-items: center;
    }

    .speedy {
        display: flex;
        margin-top: 10px;

        div {
            margin-right: 20px;

            .ant-tag {
                cursor: pointer;

                &:hover {
                    color: #1668dc;
                    border-color: #1668dc;
                }
            }
        }
    }

    .method {
        display: flex;
        flex: auto;
        overflow: hidden;
        flex-direction: column;
        margin-top: 10px;

        .ant-collapse-item:hover :deep(.ant-collapse-header-text),
        .ant-collapse-item .data:hover,
        .params .span:hover {
            color: #1668dc;
            font-weight: bold;
        }

        .func {
            display: flex;
            overflow: hidden;
            flex: auto;
        }

        .ant-collapse {
            flex: 1;
            overflow: auto;

            .ant-collapse-item {
                margin: 3px 0;
            }

            .data {
                margin-left: 32px;
                cursor: pointer;
            }
        }

        .view {
            flex: 1;
            margin-left: 10px;

            b {
                display: block;
            }

            p {
                margin-top: 10px;
            }
        }

        .params {
            overflow: auto;
            display: flex;
            flex-direction: column;

            li {
                margin: 3px 0;
                display: flex;
                align-items: center;

                .span {
                    flex: 1;
                    cursor: pointer;
                }

                .ant-input {
                    flex: 1;
                    margin-left: 10px;
                }
            }
        }
    }
}
</style>
