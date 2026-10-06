import { expressionToolsText } from './i18n';
export interface ExpressionFunctionItem {
  title: string;
  label: string;
  info: string;
  key: string;
}

export interface ExpressionFunctionGroup {
  title: string;
  key: string;
  children: ExpressionFunctionItem[];
}

export const expressionFunctionGroups: ExpressionFunctionGroup[] = [
  {
    get title() {
      return expressionToolsText('numericFunctions');
    },
    key: '0-1',
    children: [
      {
        get title() {
          return expressionToolsText('base10LogarithmLog');
        },
        label: 'log',
        get info() {
          return expressionToolsText('calculateTheBase10Logarithm');
        },
        key: '0-1-1',
      },
      {
        get title() {
          return expressionToolsText('naturalLogarithmLn');
        },
        label: 'ln',
        get info() {
          return expressionToolsText('calculateTheNaturalLogarithm');
        },
        key: '0-1-2',
      },
      {
        get title() {
          return expressionToolsText('sineSin');
        },
        label: 'sin',
        get info() {
          return expressionToolsText('calculateTheSine');
        },
        key: '0-1-3',
      },
      {
        get title() {
          return expressionToolsText('cosineCos');
        },
        label: 'cos',
        get info() {
          return expressionToolsText('calculateTheCosine');
        },
        key: '0-1-4',
      },
      {
        get title() {
          return expressionToolsText('tangentTan');
        },
        label: 'tan',
        get info() {
          return expressionToolsText('calculateTheTangent');
        },
        key: '0-1-5',
      },
      {
        get title() {
          return expressionToolsText('cotangentCtan');
        },
        label: 'ctan',
        get info() {
          return expressionToolsText('calculateTheCotangent');
        },
        key: '0-1-6',
      },
      {
        get title() {
          return expressionToolsText('exponentialAndPowerExp');
        },
        label: 'exp',
        get info() {
          return expressionToolsText('expXReturnsEToThePower');
        },
        key: '0-1-7',
      },
      {
        get title() {
          return expressionToolsText('squareRootSqrt');
        },
        label: 'sqrt',
        get info() {
          return expressionToolsText('calculateTheSquareRoot');
        },
        key: '0-1-8',
      },
      {
        get title() {
          return expressionToolsText('roundingRound');
        },
        label: 'round',
        get info() {
          return expressionToolsText('roundANumber');
        },
        key: '0-1-9',
      },
      {
        get title() {
          return expressionToolsText('integerPartInteger');
        },
        label: 'integer',
        get info() {
          return expressionToolsText('getTheIntegerPartInteger1234');
        },
        key: '0-1-10',
      },
      {
        get title() {
          return expressionToolsText('fractionalPartFrac');
        },
        label: 'frac',
        get info() {
          return expressionToolsText('getTheFractionalPartFrac1234');
        },
        key: '0-1-11',
      },
      {
        get title() {
          return expressionToolsText('digitValueByte');
        },
        label: 'byte',
        get info() {
          return expressionToolsText('getADigitValueByte4321789');
        },
        key: '0-1-12',
      },
      {
        get title() {
          return expressionToolsText('convertToNumberToNumber');
        },
        label: 'toNumber',
        get info() {
          return expressionToolsText('convertToANumber');
        },
        key: '0-1-13',
      },
    ],
  },
  {
    get title() {
      return expressionToolsText('stringFunctions');
    },
    key: '0-2',
    children: [
      {
        get title() {
          return expressionToolsText('uppercaseUpcase');
        },
        label: 'upcase',
        get info() {
          return expressionToolsText('convertAStringToUppercase');
        },
        key: '0-2-1',
      },
      {
        get title() {
          return expressionToolsText('lowercaseLowcase');
        },
        label: 'lowcase',
        get info() {
          return expressionToolsText('convertAStringToLowercase');
        },
        key: '0-2-2',
      },
      {
        get title() {
          return expressionToolsText('substringSubstr');
        },
        label: 'substr',
        get info() {
          return expressionToolsText('getASubstringSubstr12345623');
        },
        key: '0-2-3',
      },
      {
        get title() {
          return expressionToolsText('stringLengthStrlen');
        },
        label: 'strlen',
        get info() {
          return expressionToolsText('getAStringLengthStrlenAdffadsd8');
        },
        key: '0-2-4',
      },
      {
        get title() {
          return expressionToolsText('leftPaddingLpad');
        },
        label: 'lpad',
        get info() {
          return expressionToolsText('padAStringOnTheLeft');
        },
        key: '0-2-5',
      },
      {
        get title() {
          return expressionToolsText('rightPaddingRpad');
        },
        label: 'rpad',
        get info() {
          return expressionToolsText('padAStringOnTheRight');
        },
        key: '0-2-6',
      },
      {
        get title() {
          return expressionToolsText('substringPositionFind');
        },
        label: 'find',
        get info() {
          return expressionToolsText('findASubstringPositionFind12345634');
        },
        key: '0-2-7',
      },
      {
        get title() {
          return expressionToolsText('substringFrequencyFrequence');
        },
        label: 'frequence',
        get info() {
          return expressionToolsText('countSubstringOccurrencesFind12345236232');
        },
        key: '0-2-8',
      },
      {
        get title() {
          return expressionToolsText('chineseNumeralConversionCapital');
        },
        label: 'capital',
        get info() {
          return expressionToolsText('capital12345Capital12345True');
        },
        key: '0-2-9',
      },
      {
        get title() {
          return expressionToolsText('concatenateStringsStrcat');
        },
        label: 'strcat',
        get info() {
          return expressionToolsText('concatenateStringsStrcat123456123456');
        },
        key: '0-2-10',
      },
      {
        get title() {
          return expressionToolsText('wildcardMatchingMatch');
        },
        label: 'match',
        get info() {
          return expressionToolsText('matchUsingAndWildcardsMatchAD');
        },
        key: '0-2-11',
      },
      {
        get title() {
          return expressionToolsText('regularExpressionMatchRegexMatch');
        },
        label: 'regexMatch',
        get info() {
          return expressionToolsText('matchARegularExpressionRegexMatch13');
        },
        key: '0-2-12',
      },
      {
        get title() {
          return expressionToolsText('regularExpressionMatchesRegexMatchValue');
        },
        label: 'regexMatchValue',
        get info() {
          return expressionToolsText('extractRegularExpressionMatchesRegexMatchValueAS');
        },
        key: '0-2-13',
      },
      {
        get title() {
          return expressionToolsText('convertToStringToString');
        },
        label: 'toString',
        get info() {
          return expressionToolsText('convertToAString');
        },
        key: '0-2-14',
      },
    ],
  },
  {
    get title() {
      return expressionToolsText('arrayFunctions');
    },
    key: '0-3',
    children: [
      {
        get title() {
          return expressionToolsText('checkEmptyValueIsEmpty');
        },
        label: 'isEmpty',
        get info() {
          return expressionToolsText('checkAnEmptyValueIsempty1');
        },
        key: '0-3-1',
      },
      {
        get title() {
          return expressionToolsText('checkNonEmptyValueIsNotEmpty');
        },
        label: 'isNotEmpty',
        get info() {
          return expressionToolsText('checkANonEmptyValueIsnotempty0');
        },
        key: '0-3-2',
      },
      {
        get title() {
          return expressionToolsText('maximumMax');
        },
        label: 'max',
        get info() {
          return expressionToolsText('getTheMaximumMax123');
        },
        key: '0-3-3',
      },
      {
        get title() {
          return expressionToolsText('minimumMin');
        },
        label: 'min',
        get info() {
          return expressionToolsText('getTheMinimumMin123');
        },
        key: '0-3-4',
      },
      {
        get title() {
          return expressionToolsText('averageAve');
        },
        label: 'ave',
        get info() {
          return expressionToolsText('getTheAverageAve123');
        },
        key: '0-3-5',
      },
      {
        get title() {
          return expressionToolsText('countCount');
        },
        label: 'count',
        get info() {
          return expressionToolsText('countValuesCount1235');
        },
        key: '0-3-6',
      },
      {
        get title() {
          return expressionToolsText('countNonNullValuesCountNotNull');
        },
        label: 'countNotNull',
        get info() {
          return expressionToolsText('countNonNullValuesCountnotnull12');
        },
        key: '0-3-7',
      },
      {
        get title() {
          return expressionToolsText('countNullValuesCountNull');
        },
        label: 'countNull',
        get info() {
          return expressionToolsText('countNullValuesCountnull121');
        },
        key: '0-3-8',
      },
      {
        get title() {
          return expressionToolsText('sumSum');
        },
        label: 'sum',
        get info() {
          return expressionToolsText('getTheSumSum123');
        },
        key: '0-3-9',
      },
      {
        get title() {
          return expressionToolsText('standardDeviationStddev');
        },
        label: 'stddev',
        get info() {
          return expressionToolsText('calculateTheStandardDeviation');
        },
        key: '0-3-10',
      },
      {
        get title() {
          return expressionToolsText('arrayItemGetAt');
        },
        label: 'getAt',
        get info() {
          return expressionToolsText('getAnArrayItemGetat02');
        },
        key: '0-3-11',
      },
      {
        get title() {
          return expressionToolsText('distinctValuesDistinct');
        },
        label: 'distinct',
        get info() {
          return expressionToolsText('returnANewCollectionWithDuplicateValues');
        },
        key: '0-3-12',
      },
    ],
  },
  {
    get title() {
      return expressionToolsText('dateFunctions');
    },
    key: '0-4',
    children: [
      {
        get title() {
          return expressionToolsText('currentDateAndTimeCurrentDatetime');
        },
        label: 'currentDatetime',
        get info() {
          return expressionToolsText('getTheCurrentDateAndTime');
        },
        key: '0-4-1',
      },
      {
        get title() {
          return expressionToolsText('currentDateCurrentDate');
        },
        label: 'currentDate',
        get info() {
          return expressionToolsText('getTheCurrentDateAtMidnight');
        },
        key: '0-4-2',
      },
      {
        get title() {
          return expressionToolsText('currentTimestampCurrentTimestamp');
        },
        label: 'currentTimestamp',
        get info() {
          return expressionToolsText('getTheCurrentTimestamp');
        },
        key: '0-4-3',
      },
      {
        get title() {
          return expressionToolsText('dayOfMonthDay');
        },
        label: 'day',
        get info() {
          return expressionToolsText('getTheDayOfMonthStartingAt');
        },
        key: '0-4-4',
      },
      {
        get title() {
          return expressionToolsText('yearYear');
        },
        label: 'year',
        get info() {
          return expressionToolsText('getTheYearOfADate');
        },
        key: '0-4-5',
      },
      {
        get title() {
          return expressionToolsText('monthMonth');
        },
        label: 'month',
        get info() {
          return expressionToolsText('getTheMonthOfADate');
        },
        key: '0-4-6',
      },
      {
        get title() {
          return expressionToolsText('weekOfYearWeek');
        },
        label: 'week',
        get info() {
          return expressionToolsText('getTheWeekOfYear');
        },
        key: '0-4-7',
      },
      {
        get title() {
          return expressionToolsText('dayOfWeekWeekday');
        },
        label: 'weekday',
        get info() {
          return expressionToolsText('getTheDayOfWeekSundayIs');
        },
        key: '0-4-8',
      },
      {
        get title() {
          return expressionToolsText('formatDateFormatDate');
        },
        label: 'formatDate',
        get info() {
          return expressionToolsText('formatADate');
        },
        key: '0-4-9',
      },
      {
        get title() {
          return expressionToolsText('daysBetweenDatesIntegerDaySpan');
        },
        label: 'daySpan',
        get info() {
          return expressionToolsText('getTheIntegerNumberOfDaysIn');
        },
        key: '0-4-10',
      },
      {
        get title() {
          return expressionToolsText('daysBetweenDatesDecimalTimeSpan');
        },
        label: 'timeSpan',
        get info() {
          return expressionToolsText('getTheNumberOfDaysBetweenDates');
        },
        key: '0-4-11',
      },
      {
        get title() {
          return expressionToolsText('addDurationAddTime');
        },
        label: 'addTime',
        get info() {
          return expressionToolsText('addDays');
        },
        key: '0-4-12',
      },
      {
        get title() {
          return expressionToolsText('addDaysAddDays');
        },
        label: 'addDays',
        get info() {
          return expressionToolsText('addDays');
        },
        key: '0-4-13',
      },
      {
        get title() {
          return expressionToolsText('addMonthsAddMonths');
        },
        label: 'addMonths',
        get info() {
          return expressionToolsText('addMonths');
        },
        key: '0-4-14',
      },
      {
        get title() {
          return expressionToolsText('addYearsAddYears');
        },
        label: 'addYears',
        get info() {
          return expressionToolsText('addYears');
        },
        key: '0-4-15',
      },
      {
        get title() {
          return expressionToolsText('truncateDateTruncDate');
        },
        label: 'truncDate',
        get info() {
          return expressionToolsText('truncateADateYMAndD');
        },
        key: '0-4-16',
      },
      {
        get title() {
          return expressionToolsText('lastDayOfMonthLastOfMonth');
        },
        label: 'lastOfMonth',
        get info() {
          return expressionToolsText('getTheLastDayOfTheMonth');
        },
        key: '0-4-17',
      },
      {
        get title() {
          return expressionToolsText('convertToDateToDate');
        },
        label: 'toDate',
        get info() {
          return expressionToolsText('convertToADate');
        },
        key: '0-4-18',
      },
    ],
  },
  {
    get title() {
      return expressionToolsText('conditionalFunctions');
    },
    key: '0-5',
    children: [
      {
        get title() {
          return expressionToolsText('conditionalExpressionIf');
        },
        label: 'if',
        info: 'if (1,2,3)= 2 if (0,"2","3")= "3"',
        key: '0-5-1',
      },
      {
        get title() {
          return expressionToolsText('conditionalMatchingCase');
        },
        label: 'case',
        get info() {
          return expressionToolsText('theFirstArgumentIsTheConditionMatching');
        },
        key: '0-5-2',
      },
      {
        get title() {
          return expressionToolsText('nullConversionNvl');
        },
        label: 'nvl',
        get info() {
          return expressionToolsText('convertANullValue');
        },
        key: '0-5-3',
      },
    ],
  },
  {
    get title() {
      return expressionToolsText('hashingAndEncoding');
    },
    key: '0-6',
    children: [
      {
        get title() {
          return expressionToolsText('stableSHA256DigestSha256');
        },
        label: 'sha256',
        get info() {
          return expressionToolsText('stringsUseUTF8OtherValuesUse');
        },
        key: '0-6-1',
      },
    ],
  },
];
