# Data Engineering Interview Questions

## ETL / ELT
- What is the difference between ETL and ELT?
- Describe a data pipeline you built end-to-end.
- How do you handle late-arriving data in a streaming pipeline?
- What is idempotency in the context of data pipelines? Why does it matter?
- How do you handle schema evolution in a data pipeline?

## Distributed Systems & Big Data
- Explain how Apache Spark works. What is the difference between RDDs, DataFrames, and Datasets?
- What is lazy evaluation in Spark? Why is it useful?
- Explain the difference between map and flatMap in Spark.
- What is a shuffle operation? Why is it expensive?
- How do you optimize Spark jobs?
- What is Apache Kafka? Explain producers, consumers, and consumer groups.
- What is Kafka's log compaction?
- What are Kafka partitions and how do they affect parallelism?
- What is exactly-once semantics in streaming?

## Data Modeling
- What is the difference between a star schema and a snowflake schema?
- When would you use a wide table vs a normalized schema?
- What is slowly changing dimension (SCD)? Describe Type 1, 2, and 3.
- What is data vault modeling?
- When would you use columnar storage vs row storage?

## Data Warehouses & Lakes
- What is the difference between a data warehouse, data lake, and data lakehouse?
- Compare BigQuery, Redshift, and Snowflake.
- What is Delta Lake? What problem does it solve?
- Explain partitioning and clustering in a data warehouse.
- What is Z-ordering in Delta Lake?

## Workflow Orchestration
- What is Apache Airflow? Explain DAGs, tasks, and operators.
- How do you handle task dependencies and retries in Airflow?
- What is the difference between a trigger rule and an SLA in Airflow?
- Compare Airflow with Prefect or Dagster.

## SQL & Query Optimization
- How do you optimize a slow query in a distributed warehouse?
- What are query execution plans and how do you read them?
- What is query pushdown?

## System Design
- Design a data pipeline that ingests 1TB of data daily.
- How would you build a real-time event streaming system?
- Design a scalable data platform for a startup.

## Behavioral
- Tell me about the most complex data pipeline you built.
- How do you handle data quality issues in production?
- Describe a time you had to refactor a legacy data pipeline.
