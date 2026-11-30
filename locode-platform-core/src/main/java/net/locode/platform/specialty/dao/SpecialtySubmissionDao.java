package net.locode.platform.specialty.dao;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;

import net.locode.platform.specialty.po.SpecialtySubmission;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.io.StringReader;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.sql.Types;
import java.util.ArrayList;
import java.util.List;

import javax.sql.DataSource;

@Repository("specialtySubmissionDao")
public class SpecialtySubmissionDao extends BaseDaoImpl<SpecialtySubmission, String> {
    private static final String TABLE = "F_SPECIALTY_SUBMISSION";
    private static final String HEAD =
            "SUBMISSION_ID,TOP_UNIT,APPLICATION_ID,CREATOR,CREATE_TIME,LAST_UPDATOR,"
                + "REVIEWER,REVIEW_TIME,REVIEW_COMMENTS,STATUS_CODE,REVISION_NO,LAST_UPDATE_TIME";
    private final JdbcTemplate jdbc;

    public SpecialtySubmissionDao(DataSource dataSource) {
        jdbc = new JdbcTemplate(dataSource);
    }

    private static SpecialtySubmission header(ResultSet rs, int n) throws SQLException {
        SpecialtySubmission row = new SpecialtySubmission();
        row.setSubmissionId(rs.getString("SUBMISSION_ID"));
        row.setTopUnit(rs.getString("TOP_UNIT"));
        row.setApplicationId(rs.getString("APPLICATION_ID"));
        row.setCreator(rs.getString("CREATOR"));
        row.setCreateTime(rs.getTimestamp("CREATE_TIME"));
        row.setLastUpdator(rs.getString("LAST_UPDATOR"));
        row.setReviewer(rs.getString("REVIEWER"));
        row.setReviewTime(rs.getTimestamp("REVIEW_TIME"));
        row.setReviewComments(rs.getString("REVIEW_COMMENTS"));
        row.setStatusCode(rs.getString("STATUS_CODE"));
        row.setRevisionNo(rs.getLong("REVISION_NO"));
        row.setLastUpdateTime(rs.getTimestamp("LAST_UPDATE_TIME"));
        return row;
    }

    public SpecialtySubmission get(String id, boolean lock) {
        List<SpecialtySubmission> rows =
                jdbc.query(
                        "SELECT "
                                + HEAD
                                + ",MANIFEST_REF,REVIEW_JSON FROM "
                                + TABLE
                                + " WHERE SUBMISSION_ID=?"
                                + (lock ? " FOR UPDATE" : ""),
                        (rs, n) -> {
                            SpecialtySubmission row = header(rs, n);
                            row.setManifestRef(JSON.parseObject(rs.getString("MANIFEST_REF")));
                            row.setReviewJson(JSON.parseObject(rs.getString("REVIEW_JSON")));
                            return row;
                        },
                        id);
        return rows.isEmpty() ? null : rows.get(0);
    }

    public record Page(List<SpecialtySubmission> items, long total) {}

    public Page list(
            String tenant,
            String app,
            String status,
            Timestamp from,
            Timestamp until,
            int page,
            int size) {
        StringBuilder filter = new StringBuilder(" WHERE 1=1");
        List<Object> args = new ArrayList<>();
        if (app != null) {
            filter.append(" AND TOP_UNIT=? AND APPLICATION_ID=?");
            args.add(tenant);
            args.add(app);
        }
        if (status != null) {
            filter.append(" AND STATUS_CODE=?");
            args.add(status);
        }
        if (from != null) {
            filter.append(" AND LAST_UPDATE_TIME>=?");
            args.add(from);
        }
        if (until != null) {
            filter.append(" AND LAST_UPDATE_TIME<?");
            args.add(until);
        }
        long total =
                jdbc.queryForObject(
                        "SELECT COUNT(*) FROM " + TABLE + filter, Long.class, args.toArray());
        long first = (long) (page - 1) * size;
        if (first >= total) return new Page(List.of(), total);
        String order =
                (app == null ? "LAST_UPDATE_TIME" : "CREATE_TIME") + " DESC,SUBMISSION_ID ASC";
        args.add(first);
        args.add(first + size);
        return new Page(
                jdbc.query(
                        "SELECT "
                                + HEAD
                                + " FROM (SELECT "
                                + HEAD
                                + ",ROW_NUMBER() OVER (ORDER BY "
                                + order
                                + ") AS RN FROM "
                                + TABLE
                                + filter
                                + ") rows_page WHERE RN>? AND RN<=? ORDER BY RN",
                        SpecialtySubmissionDao::header,
                        args.toArray()),
                total);
    }

    public List<JSONObject> completedReviews(String tenant, String applicationId) {
        return jdbc.query(
                "SELECT REVIEW_JSON FROM "
                        + TABLE
                        + " WHERE TOP_UNIT=? AND APPLICATION_ID=? AND STATUS_CODE IN"
                        + " ('published','no_release') ORDER BY CREATE_TIME DESC,SUBMISSION_ID ASC",
                (rs, n) -> JSON.parseObject(rs.getString(1)).getJSONObject("decisions"),
                tenant,
                applicationId);
    }

    public void insert(SpecialtySubmission row) {
        jdbc.update(
                connection -> {
                    PreparedStatement st =
                            connection.prepareStatement(
                                    "INSERT INTO "
                                            + TABLE
                                            + " ("
                                            + HEAD
                                            + ",MANIFEST_REF,REVIEW_JSON) VALUES"
                                            + " (?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
                    st.setString(1, row.getSubmissionId());
                    st.setString(2, row.getTopUnit());
                    st.setString(3, row.getApplicationId());
                    st.setString(4, row.getCreator());
                    st.setTimestamp(5, new Timestamp(row.getCreateTime().getTime()));
                    st.setString(6, row.getLastUpdator());
                    st.setNull(7, Types.VARCHAR);
                    st.setNull(8, Types.TIMESTAMP);
                    st.setNull(9, Types.VARCHAR);
                    st.setString(10, row.getStatusCode());
                    st.setLong(11, row.getRevisionNo());
                    st.setTimestamp(12, new Timestamp(row.getLastUpdateTime().getTime()));
                    writeText(st, 13, row.getManifestRef().toJSONString());
                    writeText(st, 14, row.getReviewJson().toJSONString());
                    return st;
                });
    }

    public boolean update(SpecialtySubmission row, long expectedRevision) {
        return jdbc.update(
                        connection -> {
                            PreparedStatement st =
                                    connection.prepareStatement(
                                            "UPDATE "
                                                    + TABLE
                                                    + " SET LAST_UPDATOR=?,REVIEWER=?,"
                                                    + "REVIEW_TIME=?,REVIEW_COMMENTS=?,STATUS_CODE=?,REVISION_NO=?,LAST_UPDATE_TIME=?,MANIFEST_REF=?,REVIEW_JSON=?"
                                                    + " WHERE SUBMISSION_ID=? AND REVISION_NO=?");
                            st.setString(1, row.getLastUpdator());
                            st.setString(2, row.getReviewer());
                            st.setTimestamp(
                                    3,
                                    row.getReviewTime() == null
                                            ? null
                                            : new Timestamp(row.getReviewTime().getTime()));
                            writeText(st, 4, row.getReviewComments());
                            st.setString(5, row.getStatusCode());
                            st.setLong(6, row.getRevisionNo());
                            st.setTimestamp(7, new Timestamp(row.getLastUpdateTime().getTime()));
                            writeText(st, 8, row.getManifestRef().toJSONString());
                            writeText(st, 9, row.getReviewJson().toJSONString());
                            st.setString(10, row.getSubmissionId());
                            st.setLong(11, expectedRevision);
                            return st;
                        })
                == 1;
    }

    private static void writeText(PreparedStatement st, int index, String text)
            throws SQLException {
        if (text == null) st.setNull(index, Types.VARCHAR);
        else st.setCharacterStream(index, new StringReader(text), text.length());
    }
}
