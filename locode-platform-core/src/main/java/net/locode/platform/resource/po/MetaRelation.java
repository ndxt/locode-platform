package net.locode.platform.resource.po;

import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.metadata.TableReference;
import com.centit.support.database.orm.GeneratorTime;
import com.centit.support.database.orm.GeneratorType;
import com.centit.support.database.orm.ValueGenerator;
import com.centit.support.database.utils.FieldType;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import org.apache.commons.lang3.StringUtils;

import java.io.Serial;
import java.io.Serializable;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;

@Data
@Entity
@Table(name = "f_meta_relation")
@Schema(title = "表关联关系 - 元数据", description="关联明细用 json 表示")
public class MetaRelation implements TableReference, Serializable {

    @Serial
    private static final long serialVersionUID = 1L;

    @Id
    @Column(name = "RELATION_ID")
    @Schema(title = "关联ID")
    @ValueGenerator(strategy = GeneratorType.UUID22, occasion = GeneratorTime.NEW)
    private String relationId;

    @Column(name = "PARENT_TABLE_ID")
    @Schema(title = "父表ID")
    private String parentTableId;

    @Column(name = "CHILD_TABLE_ID")
    @Schema(title = "子表ID")
    private String childTableId;

    @Column(name = "RELATION_NAME")
    @Schema(title = "关联名称")
    private String relationName;

    @Column(name = "RELATION_DETAIL")
    @Schema(title = "关联明细, 键值对，主表的主见，字表的外键")
    private JSONObject relationDetail;

    @Column(name = "RELATION_COMMENT")
    @Schema(title = "关联备注")
    private String relationComment;

    @Column(name = "last_update_time")
    @Schema(title = "最后更新时间")
    private Date lastUpdateTime;

    @Column(name = "last_updator")
    @Schema(title = "修改人", description = "修改人")
    private String lastUpdator;

    @Override
    @Schema(hidden = true)
    @JSONField(serialize = false)
    public String getReferenceCode() {
        return this.relationId;
    }

    @Override
    @Schema(hidden = true)
    @JSONField(serialize = false)
    public String getReferenceName() {
        return this.relationName;
    }

    @Override
    @Schema(hidden = true)
    @JSONField(serialize = false)
    public String getTableName() {
        return "父表";
    }

    @Override
    @Schema(hidden = true)
    @JSONField(serialize = false)
    public String getParentTableName() {
        return "子表";
    }

    @Override
    @Schema(hidden = true)
    @JSONField(serialize = false)
    public Map<String, String> getReferenceColumns() {
        return CollectionsOpt.objectMapToStringMap(relationDetail);
    }

    @Override
    public boolean containColumn(String sCol) {
        if(relationDetail==null) return false;
        for (Object childCol : relationDetail.values() ) {
            if(StringUtils.equals(sCol, StringBaseOpt.castObjectToString(childCol)))
                return true;
        }
        return false;
    }


    private Object fetchObjectColumn(Map<String, Object> parentObject, String columnName){
        Object fkValue = parentObject.get(FieldType.mapPropName(columnName));
        if(fkValue == null){
            fkValue = parentObject.get(columnName);
        }
        return fkValue;
    }

    public Map<String, Object> fetchChildFk(Map<String, Object> parentObject){
        Map<String, Object> fk = new HashMap<>(8);
        if(relationDetail==null) return null;
        for (Map.Entry<String, Object> entry : relationDetail.entrySet() ) {
            Object fkValue = fetchObjectColumn(parentObject, entry.getKey());
            if(fkValue == null){
                return null;
            }
            fk.put(FieldType.mapPropName(StringBaseOpt.castObjectToString(entry.getValue())), fkValue);
            /*if(Lexer.isConstValue(mrd.getParentColumnCode())){
                fk.put(FieldType.mapPropName(mrd.getChildColumnCode()),
                    Lexer.toConstValue(mrd.getParentColumnCode()));
            }*/
        }
        return fk;
    }

    public Map<String, Object> fetchParentPk(Map<String, Object> childObject){
        Map<String, Object> pk = new HashMap<>(8);
        if(relationDetail==null) return null;
        for (Map.Entry<String, Object> entry : relationDetail.entrySet() ) {
            Object pkValue = fetchObjectColumn(childObject, StringBaseOpt.castObjectToString(entry.getValue()));
            if(pkValue==null){
                return null;
            }
            pk.put(FieldType.mapPropName(entry.getKey()), pkValue);
        }
        return pk;
    }
}
